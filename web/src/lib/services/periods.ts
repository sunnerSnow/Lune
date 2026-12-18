import { and, asc, desc, eq, gt, isNull, lt, lte, or } from "drizzle-orm";
import { conflictMessage, findPeriodConflict } from "@/lib/cycle/period-rules";
import { addDays, diffDays, formatShortDate } from "@/lib/date/date-utils";
import type { Db } from "@/lib/db/local";
import { isExclusionViolation, isUniqueViolation } from "@/lib/db/pg-errors";
import { periods } from "@/lib/db/schema";
import { isUuid, type Tx, withUser } from "@/lib/db/with-user";
import { AppError, issuesFromZod, notFound, validationFailed } from "@/lib/errors";
import { requireProfile, requireToday } from "@/lib/services/access";
import { toPeriod } from "@/lib/services/mappers";
import type { Period } from "@/lib/types";
import { endPeriodSchema, MAX_PERIOD_DAYS, periodInputSchema, startPeriodSchema } from "@/lib/validation/period-schema";

/**
 * 經期紀錄。重疊／進行中規則先在交易內檢查並回清楚的訊息，
 * 同時發生的請求由資料庫的排除約束與部分唯一索引擋下，再轉成同樣的訊息。
 */

function conflict(message: string): AppError {
  return new AppError("period_conflict", message, 409);
}

function futureDate(field: "startDate" | "endDate"): AppError {
  return validationFailed([
    { field, message: field === "startDate" ? "開始日期不能晚於今天" : "結束日期不能晚於今天" },
  ]);
}

/** 依預設經期天數算結束日（含頭尾）；沒有預設回 null（＝進行中） */
function autoEndDate(startDate: string, defaultPeriodLength: number | null): string | null {
  return defaultPeriodLength != null ? addDays(startDate, defaultPeriodLength - 1) : null;
}

async function profilePeriods(tx: Tx, userId: string, profileId: string) {
  return tx
    .select()
    .from(periods)
    .where(and(eq(periods.userId, userId), eq(periods.profileId, profileId)))
    .orderBy(asc(periods.startDate));
}

/**
 * 檢查新的日期範圍不和其他紀錄衝突。
 * autoEndNote：結束日是系統依預設經期天數算的時候，補一句說明（使用者沒填那個日期，要告訴他怎麼改）。
 */
async function assertNoConflict(
  tx: Tx,
  userId: string,
  profileId: string,
  candidate: { startDate: string; endDate: string | null },
  { excludeId, autoEndNote }: { excludeId?: string; autoEndNote?: string } = {},
): Promise<void> {
  const existing = await profilePeriods(tx, userId, profileId);
  const hit = findPeriodConflict(existing, candidate, excludeId);
  if (hit) throw conflict(conflictMessage(hit) + (autoEndNote ?? ""));
}

/** 資料庫層的衝突（同時送出的請求）轉成使用者看得懂的訊息 */
async function translateDbConflict<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isExclusionViolation(error, "periods_no_overlap")) {
      throw conflict("經期日期與其他紀錄重疊，請重新整理後再試");
    }
    if (isUniqueViolation(error, "periods_one_open_uq")) {
      throw conflict("已有進行中的經期，請先結束或編輯那一筆");
    }
    throw error;
  }
}

export async function listPeriods(db: Db, userId: string, profileId: unknown): Promise<Period[]> {
  return withUser(db, userId, async (tx) => {
    const profile = await requireProfile(tx, userId, profileId);
    return (await profilePeriods(tx, userId, profile.id)).map(toPeriod);
  });
}

/**
 * 開始經期（預設今天，可改成過去的日期；不能晚於今天）。
 * Profile 有預設經期天數時，直接算好結束日（開始日＋天數－1，可能在未來）；之後仍可用「結束」提早結束。
 * splitPrevious：前一次經期剛好在開始日結束時，先把它改到前一天結束（同一天不能屬於兩次經期）。
 */
export async function startPeriod(
  db: Db,
  userId: string,
  profileId: unknown,
  input: unknown,
  today: unknown,
): Promise<Period> {
  const day = requireToday(today);
  const parsed = startPeriodSchema.safeParse(input);
  if (!parsed.success) throw validationFailed(issuesFromZod(parsed.error));
  const { startDate, notes, splitPrevious } = parsed.data;
  if (startDate > day) throw futureDate("startDate");
  return translateDbConflict(() =>
    withUser(db, userId, async (tx) => {
      const profile = await requireProfile(tx, userId, profileId, { writable: true });
      if (splitPrevious) {
        // 前一次經期剛好在這天結束、而且更早開始：改到前一天結束，讓這天可以開始新的一次
        const [previous] = await tx
          .select()
          .from(periods)
          .where(
            and(
              eq(periods.userId, userId),
              eq(periods.profileId, profile.id),
              eq(periods.endDate, startDate),
              lt(periods.startDate, startDate),
            ),
          )
          .limit(1);
        if (previous) {
          await tx
            .update(periods)
            .set({ endDate: addDays(startDate, -1), endDateAuto: false })
            .where(and(eq(periods.id, previous.id), eq(periods.userId, userId)));
        }
      }
      const endDate = autoEndDate(startDate, profile.defaultPeriodLength);
      await assertNoConflict(
        tx,
        userId,
        profile.id,
        { startDate, endDate },
        {
          autoEndNote: endDate
            ? `（結束日依預設經期 ${profile.defaultPeriodLength} 天自動算到 ${formatShortDate(endDate)}；要用別的結束日請改用「補登」）`
            : undefined,
        },
      );
      const [row] = await tx
        .insert(periods)
        .values({ userId, profileId: profile.id, startDate, endDate, endDateAuto: endDate !== null, notes })
        .returning();
      return toPeriod(row);
    }),
  );
}

/** 結束目前進行中的經期：沒有結束日的，或預計結束日還沒到的（提早結束） */
export async function endPeriod(
  db: Db,
  userId: string,
  profileId: unknown,
  input: unknown,
  today: unknown,
): Promise<Period> {
  const day = requireToday(today);
  const parsed = endPeriodSchema.safeParse(input);
  if (!parsed.success) throw validationFailed(issuesFromZod(parsed.error));
  const { endDate } = parsed.data;
  if (endDate > day) throw futureDate("endDate");
  return withUser(db, userId, async (tx) => {
    const profile = await requireProfile(tx, userId, profileId, { writable: true });
    const [open] = await tx
      .select()
      .from(periods)
      .where(
        and(
          eq(periods.userId, userId),
          eq(periods.profileId, profile.id),
          lte(periods.startDate, day),
          or(isNull(periods.endDate), gt(periods.endDate, day)),
        ),
      )
      .orderBy(desc(periods.startDate))
      .limit(1);
    if (!open) throw new AppError("no_active_period", "目前沒有進行中的經期。要補登過去的經期，可以從日曆新增", 409);
    if (endDate < open.startDate) {
      throw validationFailed([{ field: "endDate", message: "結束日期不能早於開始日期" }]);
    }
    if (diffDays(open.startDate, endDate) + 1 > MAX_PERIOD_DAYS) {
      throw validationFailed([{ field: "endDate", message: `單次經期最長 ${MAX_PERIOD_DAYS} 天，請檢查日期` }]);
    }
    const [row] = await tx
      .update(periods)
      .set({ endDate, endDateAuto: false })
      .where(and(eq(periods.id, open.id), eq(periods.userId, userId)))
      .returning();
    return toPeriod(row);
  });
}

/**
 * 補登一次經期。結束日留空時：Profile 有預設經期天數就自動算好（開始日＋天數－1，可能在未來），
 * 沒有預設才是進行中（必須是最新的一筆）。自己填的結束日不能晚於今天。
 */
export async function createPeriod(
  db: Db,
  userId: string,
  profileId: unknown,
  input: unknown,
  today: unknown,
): Promise<Period> {
  const day = requireToday(today);
  const parsed = periodInputSchema.safeParse(input);
  if (!parsed.success) throw validationFailed(issuesFromZod(parsed.error));
  const v = parsed.data;
  if (v.startDate > day) throw futureDate("startDate");
  if (v.endDate !== null && v.endDate > day) throw futureDate("endDate");
  return translateDbConflict(() =>
    withUser(db, userId, async (tx) => {
      const profile = await requireProfile(tx, userId, profileId, { writable: true });
      const endDate = v.endDate ?? autoEndDate(v.startDate, profile.defaultPeriodLength);
      await assertNoConflict(
        tx,
        userId,
        profile.id,
        { startDate: v.startDate, endDate },
        {
          autoEndNote:
            v.endDate === null && endDate
              ? `（結束日留空，依預設經期 ${profile.defaultPeriodLength} 天自動算到 ${formatShortDate(endDate)}；可以自己填結束日期）`
              : undefined,
        },
      );
      const [row] = await tx
        .insert(periods)
        .values({
          userId,
          profileId: profile.id,
          startDate: v.startDate,
          endDate,
          endDateAuto: v.endDate === null && endDate !== null,
          notes: v.notes,
        })
        .returning();
      return toPeriod(row);
    }),
  );
}

async function requirePeriod(tx: Tx, userId: string, periodId: unknown) {
  if (!isUuid(periodId)) throw notFound("這筆經期紀錄");
  const [row] = await tx
    .select()
    .from(periods)
    .where(and(eq(periods.id, periodId), eq(periods.userId, userId)))
    .limit(1);
  if (!row) throw notFound("這筆經期紀錄");
  return row;
}

/**
 * 編輯一次經期的日期與備註。結束日原則上不能晚於今天；
 * 原本就是預計結束日（還沒到）的那一筆可以調整成別的未來日期（提早或延後），長度上限照舊。
 */
export async function updatePeriod(
  db: Db,
  userId: string,
  periodId: unknown,
  input: unknown,
  today: unknown,
): Promise<Period> {
  const day = requireToday(today);
  const parsed = periodInputSchema.safeParse(input);
  if (!parsed.success) throw validationFailed(issuesFromZod(parsed.error));
  const v = parsed.data;
  if (v.startDate > day) throw futureDate("startDate");
  return translateDbConflict(() =>
    withUser(db, userId, async (tx) => {
      const current = await requirePeriod(tx, userId, periodId);
      const planned = current.endDate !== null && current.endDate > day;
      if (v.endDate !== null && v.endDate > day && !planned) throw futureDate("endDate");
      await requireProfile(tx, userId, current.profileId, { writable: true });
      await assertNoConflict(tx, userId, current.profileId, v, { excludeId: current.id });
      const [row] = await tx
        .update(periods)
        .set({
          startDate: v.startDate,
          endDate: v.endDate,
          // 結束日有改就算使用者自己定的，之後改預設經期天數不會再重算它
          ...(v.endDate !== current.endDate ? { endDateAuto: false } : {}),
          notes: v.notes,
        })
        .where(and(eq(periods.id, current.id), eq(periods.userId, userId)))
        .returning();
      return toPeriod(row);
    }),
  );
}

export async function deletePeriod(db: Db, userId: string, periodId: unknown): Promise<void> {
  await withUser(db, userId, async (tx) => {
    const current = await requirePeriod(tx, userId, periodId);
    await requireProfile(tx, userId, current.profileId, { writable: true });
    await tx.delete(periods).where(and(eq(periods.id, current.id), eq(periods.userId, userId)));
  });
}
