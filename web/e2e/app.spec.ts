import { expect, test } from "@playwright/test";
import { expectToast, loginDemo, registerFresh, shiftMonth, todayInTaipei } from "./helpers";

test.describe("未登入", () => {
  test("私人頁面導向登入；隱私權政策與使用條款不用登入就能看；有安全標頭 @desktop", async ({ page, request }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/calendar?d=2026-01-01");
    await expect(page).toHaveURL(/\/login$/);

    await page.goto("/privacy");
    await expect(page.getByRole("heading", { name: "隱私權政策" })).toBeVisible();
    await page.goto("/terms");
    await expect(page.getByRole("heading", { name: "使用條款" })).toBeVisible();

    const res = await request.get("/login");
    expect(res.headers()["x-frame-options"]).toBe("DENY");
    expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");

    const exp = await request.get("/api/export", { maxRedirects: 0 });
    expect([302, 307, 401]).toContain(exp.status());

    // service worker 不用登入就拿得到（瀏覽器背景更新時不一定帶 cookie）
    const sw = await request.get("/sw.js", { maxRedirects: 0 });
    expect(sw.status()).toBe(200);
    expect(sw.headers()["content-type"]).toContain("javascript");

    // 排程路由：沒帶密鑰 401，不是導向登入；帶對的密鑰才會跑
    const cron = await request.get("/api/cron/reminders", { maxRedirects: 0 });
    expect(cron.status()).toBe(401);
    const wrong = await request.get("/api/cron/reminders", { headers: { authorization: "Bearer nope" } });
    expect(wrong.status()).toBe(401);
    const ok = await request.get("/api/cron/reminders", {
      headers: { authorization: `Bearer ${process.env.E2E_CRON_SECRET}` },
    });
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toMatchObject({ today: todayInTaipei() });
  });

  test("首頁：未登入看到介紹頁，可以前往登入與條款；影片不用登入就拿得到；登入後直接進自己的首頁 @desktop", async ({
    page,
    request,
  }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1, name: "輕輕記下，慢慢看懂自己" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "你的資料只屬於你" })).toBeAttached();
    await expect(page.getByRole("img", { name: /^Luné 首頁/ })).toBeVisible();

    // 靜態資源不經過登入檢查
    const film = await request.get("/landing/lune-intro.mp4", { maxRedirects: 0 });
    expect(film.status()).toBe(200);
    expect(film.headers()["content-type"]).toContain("video/mp4");

    await page.getByRole("contentinfo").getByRole("link", { name: "隱私權政策" }).click();
    await expect(page.getByRole("heading", { name: "隱私權政策" })).toBeVisible();

    await page.goto("/");
    await page.getByRole("banner").getByRole("link", { name: "開始記錄" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.getByRole("button", { name: /以示範使用者 A登入/ }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("首頁：系統要求減少動態效果時是完整的靜態版 @desktop", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "輕輕記下，慢慢看懂自己" })).toBeVisible();
    await expect(page.locator(".landing")).not.toHaveAttribute("data-motion");
    await expect(page.locator("html")).not.toHaveClass(/lenis/);
    // 每個步驟自己帶截圖（不依賴捲動切換畫面）
    await expect(page.getByRole("img", { name: "經血量選了「普通」。" })).toBeVisible();
  });

  test("忘記密碼不透露帳號是否存在；重設密碼與驗證 Email 的連結無效時會說明", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("link", { name: "忘記密碼？" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await page.getByLabel("Email").fill("nobody@example.test");
    await page.getByRole("button", { name: "寄出重設連結" }).click();
    await expect(page.getByRole("status")).toContainText("如果這個 Email 有註冊 Luné");

    await page.goto("/reset-password");
    await expect(page.getByRole("status")).toContainText("連結不完整");
    await page.goto("/reset-password?token=not-a-real-token");
    await page.getByLabel(/^新密碼/).fill("new-password-123");
    await page.getByLabel("再輸入一次新密碼").fill("new-password-456");
    await page.getByRole("button", { name: "更新密碼" }).click();
    // Next 的路由播報也是 role=alert，所以依文字找
    await expect(page.getByRole("alert").filter({ hasText: "兩次輸入的密碼不一樣" })).toBeVisible();
    await page.getByLabel("再輸入一次新密碼").fill("new-password-123");
    await page.getByRole("button", { name: "更新密碼" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "失效" })).toBeVisible();
    await expect(page.getByRole("link", { name: "重新申請" })).toHaveAttribute("href", "/forgot-password");

    await page.goto("/verify-email?token=not-a-real-token");
    await page.getByRole("button", { name: "完成驗證" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "失效" })).toBeVisible();

    await page.goto("/login?notice=check-mail");
    await expect(page.getByRole("status")).toContainText("請到信箱收信");
  });
});

// 示範使用者在手機與桌面兩組測試間共用同一份資料：這裡只讀，不寫入
test.describe("示範使用者 A（有範例資料）", () => {
  test("首頁顯示週期與預測；日曆標出經期與預測 @desktop", async ({ page }) => {
    await loginDemo(page, "A");
    await expect(page.getByText("週期第 13 天")).toBeVisible();
    await expect(page.getByText("下次經期")).toBeVisible();
    await page.goto("/calendar");
    await expect(page.getByRole("link", { name: /經期/ }).first()).toBeVisible();
    await expect(page.getByRole("list", { name: "圖例" })).toBeVisible();
  });

  test("「無症狀」與其他症狀互斥", async ({ page }) => {
    await loginDemo(page, "A");
    await page.getByRole("button", { name: /記錄今天|編輯今天/ }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "腰痠" }).click();
    await sheet.getByRole("button", { name: "無症狀" }).click();
    await expect(sheet.getByRole("button", { name: "無症狀" })).toHaveAttribute("aria-pressed", "true");
    await expect(sheet.getByRole("button", { name: "腰痠" })).toHaveAttribute("aria-pressed", "false");
    await sheet.getByRole("button", { name: "經痛" }).click();
    await expect(sheet.getByRole("button", { name: "無症狀" })).toHaveAttribute("aria-pressed", "false");
  });

  test("分析頁：時間範圍切換，趨勢圖與頻率圖都有表格檢視 @desktop", async ({ page }) => {
    await loginDemo(page, "A");
    await page.goto("/analytics?range=12m");
    await expect(page.getByRole("link", { name: "近 1 年" })).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("group", { name: /週期長度趨勢，共 \d+ 個週期/ })).toBeVisible();
    await expect(page.getByRole("list", { name: "症狀出現天數" }).getByRole("listitem").first()).toBeVisible();
    const tables = page.getByText("以表格檢視");
    await expect(tables).toHaveCount(3);
    await tables.first().click();
    await expect(page.getByRole("table").first()).toBeVisible();
  });

  test("匯出：CSV 有 BOM 與中文欄位；.ics 先預覽，檔案裡只有日期與中性名稱", async ({ page }) => {
    await loginDemo(page, "A");
    await page.goto("/settings");
    const csv = page.waitForEvent("download");
    await page.getByRole("link", { name: /經期紀錄（CSV）/ }).click();
    const csvText = (await (await (await csv).createReadStream()).toArray()).join("");
    expect(csvText.startsWith("﻿Profile,開始日期,結束日期,天數,備註")).toBe(true);

    await page.getByRole("button", { name: /預測加入行事曆/ }).click();
    const sheet = page.getByRole("dialog", { name: "加入行事曆" });
    await sheet.getByRole("radio", { name: "Luné 提醒" }).click();
    await expect(sheet.getByRole("region", { name: "預覽" })).toContainText("Luné 提醒");
    const ics = page.waitForEvent("download");
    await sheet.getByRole("link", { name: "下載 .ics" }).click();
    const icsText = (await (await (await ics).createReadStream()).toArray()).join("");
    expect(icsText).toContain("BEGIN:VEVENT");
    expect(icsText).toContain("SUMMARY:Luné 提醒");
    expect(icsText).not.toMatch(/經期|經血|症狀|示範使用者/);
  });

  test("切換 Profile 後首頁資料跟著換", async ({ page }) => {
    await loginDemo(page, "A");
    await expect(page.getByText("週期第 13 天")).toBeVisible();
    await page.getByRole("button", { name: /切換 Profile/ }).click();
    await page.getByRole("button", { name: "媽媽" }).click();
    await expect(page.getByText("依預設週期 30 天計算")).toBeVisible();
    await expect(page.getByText("週期第 13 天")).toHaveCount(0);
  });
});

test.describe("全新帳號", () => {
  test("記錄今天後同一天再存是更新，不會多一筆 @desktop", async ({ page }) => {
    await registerFresh(page);
    await page.getByRole("button", { name: "記錄今天" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "頭痛" }).click();
    await sheet.getByRole("radio", { name: "平靜" }).click();
    await sheet.getByRole("button", { name: "儲存" }).click();
    await expectToast(page, "已儲存");
    await expect(page.getByRole("button", { name: "編輯今天" })).toBeVisible();

    // 再開一次：帶出既有紀錄，改心情後儲存 → 仍然只有一筆
    await page.getByRole("button", { name: "編輯今天" }).click();
    await expect(sheet.getByRole("button", { name: "頭痛" })).toHaveAttribute("aria-pressed", "true");
    await sheet.getByRole("radio", { name: "愉快" }).click();
    await sheet.getByRole("button", { name: "儲存" }).click();
    await expectToast(page, "已儲存");
    const today = todayInTaipei();
    const md = `${Number(today.slice(5, 7))}/${Number(today.slice(8))}`;
    const rows = page.getByRole("link").filter({ hasText: md }).filter({ hasText: "頭痛" });
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("愉快");
  });

  test("開始經期 → 首頁顯示經期第 1 天、按鈕換成結束 → 結束經期", async ({ page }) => {
    await registerFresh(page);
    await expect(page.getByText("記錄第一次經期後，就能看到週期")).toBeVisible();

    await page.getByRole("button", { name: "開始生理期" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "開始", exact: true }).click();
    await expectToast(page, "開始");
    await expect(page.getByText("經期第 1 天")).toBeVisible();
    await expect(page.getByRole("button", { name: "結束生理期" })).toBeVisible();

    // 日曆：今天標成經期
    const today = todayInTaipei();
    await page.goto(`/calendar?d=${today}`);
    await expect(page.getByRole("link", { name: new RegExp(`${Number(today.slice(8))} 日，今天，經期中`) })).toBeVisible();

    // 當日詳情可以直接打開「編輯這次經期」，帶出開始日期
    await page.getByRole("button", { name: "編輯這次經期" }).click();
    await expect(page.getByRole("dialog").getByLabel("開始日期")).toHaveValue(today);
    await page.getByRole("dialog").getByRole("button", { name: "關閉" }).click();

    await page.goto("/dashboard");
    await page.getByRole("button", { name: "結束生理期" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "結束", exact: true }).click();
    await expectToast(page, "結束");
    // 今天是結束日：仍是經期第 1 天，按鈕換成編輯（再開始一筆只會重疊）
    await expect(page.getByRole("button", { name: "編輯生理期" })).toBeVisible();
    await expect(page.getByText("經期第 1 天")).toBeVisible();
  });

  test("有預設週期與經期：開始時自動算好結束日，預測是單一日期，可提早結束", async ({ page }) => {
    await registerFresh(page);
    await page.goto("/settings");
    await page.getByRole("button", { name: /^編輯「/ }).click();
    const profileSheet = page.getByRole("dialog");
    await profileSheet.getByLabel("預設週期（天）").fill("28");
    await profileSheet.getByLabel("預設經期（天）").fill("5");
    await profileSheet.getByRole("button", { name: "儲存" }).click();
    await expectToast(page, "已儲存");

    await page.goto("/dashboard");
    await page.getByRole("button", { name: "開始生理期" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("依預設經期 5 天自動計算")).toBeVisible();
    await sheet.getByRole("button", { name: "開始", exact: true }).click();
    await expectToast(page, /開始，預計 .+ 結束/);
    await expect(page.getByText("經期第 1 天")).toBeVisible();
    await expect(page.getByText("依預設週期 28 天計算")).toBeVisible();
    // 單一日期：「28 天後」，不是「25–31 天後」這種區間
    await expect(page.getByText(/預測\s*\d+\/\d+\s*28 天後/)).toBeVisible();

    // 預計結束日還沒到：仍可提早結束
    await page.getByRole("button", { name: "結束生理期" }).click();
    await expect(page.getByRole("dialog").getByText(/原本預計/)).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "結束", exact: true }).click();
    await expectToast(page, "結束");
    await expect(page.getByRole("button", { name: "編輯生理期" })).toBeVisible();
  });

  test("從日曆補登上個月的經期；與它重疊的補登會被擋下", async ({ page }) => {
    await registerFresh(page);
    const ym = shiftMonth(todayInTaipei().slice(0, 7), -1);
    await page.goto(`/calendar?m=${ym}&d=${ym}-03`);
    await page.getByRole("button", { name: "補登：這天開始經期" }).click();
    let sheet = page.getByRole("dialog");
    await expect(sheet.getByLabel("開始日期")).toHaveValue(`${ym}-03`);
    await sheet.getByLabel(/結束日期/).fill(`${ym}-07`);
    await sheet.getByRole("button", { name: "儲存" }).click();
    await expectToast(page, "已儲存經期");
    await expect(page.getByRole("link", { name: new RegExp(`5 日，經期`) })).toBeVisible();

    await page.goto(`/calendar?m=${ym}&d=${ym}-09`);
    await page.getByRole("button", { name: "補登：這天開始經期" }).click();
    sheet = page.getByRole("dialog");
    await sheet.getByLabel("開始日期").fill(`${ym}-06`);
    await sheet.getByLabel(/結束日期/).fill(`${ym}-10`);
    await sheet.getByRole("button", { name: "儲存" }).click();
    await expect(sheet.getByRole("alert")).toContainText("重疊");
  });

  test("重寄驗證信、提醒設定、新增 Profile、匯出 JSON、刪除帳號（密碼錯誤先被擋）", async ({ page }) => {
    const { email, password } = await registerFresh(page, "本人");
    await page.goto("/settings");
    // e2e 的寄信是 log 模式：新帳號還沒驗證，可以重寄
    await page.getByRole("button", { name: /Email 還沒驗證/ }).click();
    await expect(page.getByRole("status").filter({ hasText: "驗證信已寄出" })).toBeVisible();

    // 提醒：每個 Profile 各自設定，改了立刻存
    const reminders = page.getByRole("region", { name: /REMINDERS/ });
    await expect(reminders.getByText(/^這台裝置的通知/)).toBeVisible();
    await expect(reminders.getByRole("radio", { name: "前 2 天" })).toHaveAttribute("aria-checked", "true");
    await reminders.getByRole("radio", { name: "前 3 天" }).click();
    await expect(reminders.getByRole("radio", { name: "前 3 天" })).toHaveAttribute("aria-checked", "true");
    await reminders.getByRole("switch", { name: /很久沒記錄時提醒/ }).click();
    await expect(reminders.getByRole("switch", { name: /很久沒記錄時提醒/ })).toHaveAttribute("aria-checked", "false");
    await expect(reminders.getByRole("radio", { name: "前 3 天" })).toBeEnabled();
    await page.reload();
    await expect(reminders.getByRole("radio", { name: "前 3 天" })).toHaveAttribute("aria-checked", "true");
    await expect(reminders.getByRole("switch", { name: /很久沒記錄時提醒/ })).toHaveAttribute("aria-checked", "false");

    // 點通知打開的網址：不是自己的 Profile 就照原本的進首頁
    await page.goto("/api/reminders/open?profile=00000000-0000-4000-8000-000000000000");
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/settings");

    await page.getByRole("button", { name: "新增 Profile" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("顯示名稱").fill("妹妹");
    await sheet.getByRole("button", { name: "新增" }).click();
    await expectToast(page, "已新增「妹妹」");

    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "下載我的資料（JSON）" }).click();
    const file = await download;
    const json = JSON.parse((await (await file.createReadStream()).toArray()).join(""));
    expect(json.format).toBe("lune-export@1");
    expect(json.account.email).toBe(email);
    expect(json.profiles.map((p: { displayName: string }) => p.displayName)).toEqual(["本人", "妹妹"]);

    await page.getByRole("button", { name: "刪除帳號與所有資料" }).click();
    const del = page.getByRole("dialog", { name: "刪除帳號" });
    await del.getByLabel("我了解刪除後無法復原").check();
    await del.getByLabel("請輸入密碼確認").fill("wrong-password");
    await del.getByRole("button", { name: "永久刪除帳號" }).click();
    await expect(del.getByRole("alert")).toContainText("密碼不正確");

    await del.getByLabel("請輸入密碼確認").fill(password);
    await del.getByRole("button", { name: "永久刪除帳號" }).click();
    await expect(page).toHaveURL(/\/login\?deleted=1$/);
    await expect(page.getByText("帳號與所有資料已刪除。")).toBeVisible();

    // 刪除後無法再登入
    await page.getByLabel("Email").fill(email);
    await page.getByLabel(/^密碼/).fill(password);
    await page.getByRole("button", { name: "登入", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Email 或密碼不正確" })).toBeVisible();
  });
});
