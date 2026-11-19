"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/lib/cx";

/**
 * 元素一出現就取得焦點。React 的 autoFocus 在這個 <dialog> 裡沒有作用（實測焦點留在 ✕），所以用 callback ref；
 * 放在模組層級，參照固定，面板重新 render 時不會再搶焦點。
 */
function focusOnMount(el: HTMLElement | null) {
  el?.focus();
}

/**
 * 玻璃底部面板（原生 <dialog>：自帶焦點鎖定、Esc 關閉、背景不可操作）。
 * 手機貼底、桌面置中。關閉一律經過 onClose，由呼叫端決定是否真的關。
 * - footer：固定在面板底部、不跟著內容捲動（放「儲存」這類主要動作，矮螢幕也不用捲到底才按得到）。
 * - dirty：有還沒儲存的修改時，點背景、按 ✕ 或 Esc 先在底部問一次，不直接丟掉。
 */
export function Sheet({
  open,
  onClose,
  title,
  aside,
  footer,
  dirty = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** 標題右側（例如日期選擇） */
  aside?: ReactNode;
  /** 固定在底部的動作列 */
  footer?: ReactNode;
  /** 有沒有還沒儲存的修改 */
  dirty?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [askDiscard, setAskDiscard] = useState(false);
  const promptId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const requestClose = () => {
    if (dirty) setAskDiscard(true);
    else onClose();
  };

  const keepEditing = () => {
    setAskDiscard(false);
    closeButton.current?.focus();
  };

  const discard = () => {
    setAskDiscard(false);
    onClose();
  };

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        // 不能取消的 cancel：瀏覽器會直接關掉（Chrome 對沒有使用者操作、連按兩次的 Esc 會這樣），交給下面的 onClose 同步
        if (!e.cancelable) return;
        e.preventDefault();
        // 已經在問「要不要放棄」時再按一次 Esc＝放棄，跟 Chrome 的強制關閉一致
        if (dirty && !askDiscard) setAskDiscard(true);
        else discard();
      }}
      onClose={() => {
        // 瀏覽器自己關掉了 dialog：同步回呼叫端，避免狀態以為面板還開著
        if (open) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
      className="sheet m-0 w-full max-w-none bg-transparent p-0 text-white open:animate-rise fixed inset-x-0 bottom-0 top-auto max-h-[92dvh] sm:inset-0 sm:m-auto sm:max-h-[86dvh] sm:max-w-lg"
    >
      <div
        className="glass-deep flex max-h-[92dvh] flex-col rounded-t-[var(--radius-sheet)] border-b-0 sm:max-h-[86dvh] sm:rounded-[var(--radius-sheet)] sm:border-b"
        // 面板底色要夠深：白字（含 88% 的次要字）在上面要有 4.5:1 以上
        style={{ background: "rgb(58 104 128 / 0.92)" }}
      >
        <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-white/60 sm:hidden" aria-hidden="true" />
        <div className="flex items-center gap-3 px-5 pt-3 pb-1 sm:pt-5">
          <h2 className="flex-1 text-lg font-medium tracking-[0.14em]">{title}</h2>
          {aside}
          <button ref={closeButton} type="button" onClick={requestClose} className="circle-btn sm" aria-label="關閉">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div
          className={cx(
            "overflow-y-auto px-5 pt-2",
            footer || askDiscard ? "pb-4" : "pb-[max(1.5rem,env(safe-area-inset-bottom))]",
          )}
        >
          {children}
        </div>
        {(footer || askDiscard) && (
          <div className="flex-none border-t border-line px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {askDiscard ? (
              <div
                role="group"
                aria-labelledby={promptId}
                className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 py-1"
              >
                <p id={promptId} className="w-full text-center text-sm tracking-wider">
                  還沒儲存，要放棄這次的修改嗎？
                </p>
                {/* 焦點先停在安全的選項 */}
                <button type="button" onClick={keepEditing} ref={focusOnMount} className="chip solid min-h-11">
                  繼續編輯
                </button>
                <button type="button" onClick={discard} className="chip min-h-11">
                  放棄修改
                </button>
              </div>
            ) : (
              footer
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
