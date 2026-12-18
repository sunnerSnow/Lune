"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  type ActionError,
  createPeriodAction,
  deletePeriodAction,
  endPeriodAction,
  startPeriodAction,
  updatePeriodAction,
} from "@/app/actions";
import { ConfirmDelete, Field, fieldErrors, FormError } from "@/components/logs/form-bits";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { addDays, formatDate, formatShortDate, isIsoDate, localToday } from "@/lib/date/date-utils";
import type { Period } from "@/lib/types";

export type PeriodMode =
  | { kind: "start" }
  | { kind: "end"; period: Period }
  | { kind: "create"; startDate?: string }
  | { kind: "edit"; period: Period };

const TITLES: Record<PeriodMode["kind"], string> = {
  start: "開始生理期",
  end: "結束生理期",
  create: "補登經期",
  edit: "編輯經期",
};

/**
 * 經期的開始／結束／補登／編輯。
 * 開始／補登沒填結束日：Profile 有預設經期天數時，伺服器會直接算好結束日，這裡只預告是哪一天。
 * 重疊、第二筆進行中、結束早於開始等規則由服務層與資料庫把關，這裡只顯示錯誤訊息。
 */
export function PeriodSheet({
  open,
  onClose,
  profileId,
  today,
  defaultPeriodLength,
  mode,
}: {
  open: boolean;
  onClose: () => void;
  profileId: string;
  today: string;
  defaultPeriodLength: number | null;
  mode: PeriodMode;
}) {
  const router = useRouter();
  const toast = useToast();
  const initial =
    mode.kind === "edit"
      ? { start: mode.period.startDate, end: mode.period.endDate ?? "", notes: mode.period.notes ?? "" }
      : mode.kind === "create"
        ? { start: mode.startDate ?? "", end: "", notes: "" }
        : { start: today, end: today, notes: "" };
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [notes, setNotes] = useState(initial.notes);
  const [error, setError] = useState<ActionError | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [pending, startTransition] = useTransition();
  const errors = fieldErrors(error);

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const now = localToday();
      const body = { startDate: start, endDate: end || null, notes };
      const res =
        mode.kind === "start"
          ? await startPeriodAction(profileId, { startDate: start, notes }, now)
          : mode.kind === "end"
            ? await endPeriodAction(profileId, { endDate: end }, now)
            : mode.kind === "create"
              ? await createPeriodAction(profileId, body, now)
              : await updatePeriodAction(mode.period.id, body, now);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const p = res.value;
      toast.success(
        mode.kind === "start"
          ? p.endDate
            ? `已記錄 ${formatShortDate(p.startDate)} 開始，預計 ${formatShortDate(p.endDate)} 結束`
            : `已記錄 ${formatShortDate(p.startDate)} 開始`
          : mode.kind === "end"
            ? `已記錄 ${formatShortDate(p.endDate ?? end)} 結束`
            : "已儲存經期",
      );
      router.refresh();
      onClose();
    });
  };

  // 今天是這次經期的結束日（而且不是今天才開始）：可以改成「到昨天結束，今天開始新的一次」
  const canSplit = mode.kind === "edit" && mode.period.endDate === today && mode.period.startDate < today;
  const splitToday = () => {
    setError(null);
    startTransition(async () => {
      // 開始日與「今天」用同一個值（跨午夜時面板上的 today 可能已經是昨天）
      const now = localToday();
      const res = await startPeriodAction(profileId, { startDate: now, notes: "", splitPrevious: true }, now);
      if (!res.ok) {
        setError(res.error);
        setSplitting(false);
        return;
      }
      toast.success(`已從 ${formatShortDate(res.value.startDate)} 開始新的一次經期`);
      router.refresh();
      onClose();
    });
  };

  const remove = () => {
    if (mode.kind !== "edit") return;
    startTransition(async () => {
      const res = await deletePeriodAction(mode.period.id);
      if (!res.ok) {
        setError(res.error);
        setConfirming(false);
        return;
      }
      toast.success("已刪除這次經期");
      router.refresh();
      onClose();
    });
  };

  const showStart = mode.kind !== "end";
  const showEnd = mode.kind !== "start";
  const dirty = start !== initial.start || end !== initial.end || notes !== initial.notes;
  // 開始、或補登時結束日留空：依預設經期天數算出的結束日（伺服器用同一個算法存檔）
  const autoEnd =
    (mode.kind === "start" || (mode.kind === "create" && !end)) && defaultPeriodLength !== null && isIsoDate(start)
      ? addDays(start, defaultPeriodLength - 1)
      : null;
  // 編輯：原本就是預計結束日（還沒到）的可以調整成別的未來日期，其餘不能晚於今天
  const plannedEnd = mode.kind === "edit" && initial.end > today;
  const endMax = plannedEnd ? undefined : today;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={TITLES[mode.kind]}
      dirty={dirty}
      footer={
        <div className="flex flex-col items-center gap-3">
          <FormError error={error} />
          <button
            type="button"
            onClick={submit}
            disabled={pending || (showStart && !start) || (mode.kind === "end" && !end)}
            className="oval h-16 w-48 text-base"
          >
            {pending ? "儲存中…" : mode.kind === "start" ? "開始" : mode.kind === "end" ? "結束" : "儲存"}
          </button>
        </div>
      }
    >
      {mode.kind === "end" && (
        <p className="mt-1 text-sm tracking-wider">
          這次經期從 <span className="font-en">{formatDate(mode.period.startDate)}</span> 開始
          {mode.period.endDate && (
            <span className="mt-1 block text-ink-soft">
              原本預計 <span className="font-en">{formatDate(mode.period.endDate)}</span> 結束，可以改成實際結束的日期
            </span>
          )}
        </p>
      )}

      {showStart && (
        <Field
          label="開始日期"
          error={errors.startDate}
          hint={mode.kind === "start" ? "預設今天；忘了記錄可以改成實際開始的日期" : undefined}
        >
          {({ id, describedBy, invalid }) => (
            <input
              id={id}
              type="date"
              className="field-input font-en"
              value={start}
              max={today}
              required
              aria-describedby={describedBy}
              aria-invalid={invalid}
              onChange={(e) => setStart(e.target.value)}
            />
          )}
        </Field>
      )}

      {autoEnd && defaultPeriodLength !== null && (
        <p className="mt-3 text-sm tracking-wider" aria-live="polite">
          預計 <span className="font-en">{formatDate(autoEnd)}</span> 結束
          <span className="mt-0.5 block text-xs text-ink-soft">
            {mode.kind === "create"
              ? `結束日期留空，就依預設經期 ${defaultPeriodLength} 天自動計算；也可以自己填`
              : `依預設經期 ${defaultPeriodLength} 天自動計算；提早結束可以再按「結束生理期」`}
          </span>
        </p>
      )}

      {showEnd && (
        <Field
          label={mode.kind === "end" ? "結束日期" : "結束日期（選填）"}
          error={errors.endDate}
          hint={
            mode.kind === "end"
              ? "預設今天"
              : plannedEnd
                ? mode.kind === "edit" && mode.period.endDateAuto
                  ? "系統依預設經期算的預計結束日，改預設天數時會跟著重算；改成別的日期就固定下來。留空＝進行中"
                  : "這是預計結束日，可以提早或延後；留空＝進行中"
                : mode.kind === "create" && defaultPeriodLength !== null
                  ? `留空會依預設經期 ${defaultPeriodLength} 天自動計算`
                  : "還沒結束可以留空；同時只能有一筆進行中的經期"
          }
        >
          {({ id, describedBy, invalid }) => (
            <input
              id={id}
              type="date"
              className="field-input font-en"
              value={end}
              min={(mode.kind === "end" ? mode.period.startDate : start) || undefined}
              max={endMax}
              required={mode.kind === "end"}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              onChange={(e) => setEnd(e.target.value)}
            />
          )}
        </Field>
      )}

      {showStart && (
        <Field label="備註" error={errors.notes}>
          {({ id, describedBy, invalid }) => (
            <textarea
              id={id}
              rows={2}
              maxLength={500}
              className="field-input resize-none"
              placeholder="選填"
              value={notes}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              onChange={(e) => setNotes(e.target.value)}
            />
          )}
        </Field>
      )}

      {canSplit && (
        <div className="mt-6 border-t border-line pt-3 text-sm">
          {splitting ? (
            <div role="group" aria-label="確認開始新的一次經期" className="flex flex-wrap items-center gap-3">
              <span className="tracking-wider">
                這次改到 {formatShortDate(addDays(today, -1))} 結束，今天開始新的一次？
              </span>
              <button type="button" onClick={splitToday} disabled={pending} className="chip solid">
                {pending ? "處理中…" : "確定"}
              </button>
              <button type="button" onClick={() => setSplitting(false)} disabled={pending} className="chip">
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSplitting(true)}
              className="inline-flex min-h-11 items-center gap-1.5 tracking-[0.14em]"
            >
              今天其實是新的一次經期
            </button>
          )}
        </div>
      )}

      {/* 刪除留在內容最下面，跟底部的主要按鈕分開 */}
      {mode.kind === "edit" && (
        <div className="mt-6 flex justify-center">
          <ConfirmDelete
            label="刪除這次經期"
            confirming={confirming}
            pending={pending}
            onAsk={() => setConfirming(true)}
            onCancel={() => setConfirming(false)}
            onConfirm={remove}
          />
        </div>
      )}
    </Sheet>
  );
}
