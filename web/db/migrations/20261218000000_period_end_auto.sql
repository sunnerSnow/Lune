-- 經期的結束日是不是系統依 Profile 預設經期天數自動算的。
-- 可重複執行（if not exists）。對應 src/lib/services/periods.ts、profiles.ts。
--
-- * true：開始／補登時沒填結束日，由系統算出（開始日＋預設經期天數－1）。
-- * false：使用者自己填的、按「結束」定下來的，或編輯時改過結束日的。
-- * 用途：改 Profile 的預設經期天數時，只重算「自動算的、而且還沒到」的結束日，
--   不會蓋掉使用者手動調整過的預計結束日。
-- * 既有資料一律是 false（不回填）：已經存好的結束日不會被之後的設定變更改動。
alter table lune.periods add column if not exists end_date_auto boolean not null default false;
