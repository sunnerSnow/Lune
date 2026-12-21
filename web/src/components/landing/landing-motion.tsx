"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { type ReactNode, useEffect, useRef } from "react";

/** 軌道上玫瑰光球的起點（對齊標誌裡光球的位置：軌道的右上） */
const ORBIT_START = 0.36;

/**
 * 啟動介紹頁的動態效果，回傳清理函式。
 * 動畫用 GSAP ＋ ScrollTrigger；平滑捲動只用 Lenis 一套，並把它的捲動事件接到 ScrollTrigger。
 * 內容都是伺服器畫好的：這裡只加動畫、切換 class 與屬性，清理時全部還原。
 */
function startMotion(root: HTMLElement): () => void {
  gsap.registerPlugin(ScrollTrigger);
  const html = document.documentElement;
  const undo: Array<() => void> = [];
  const on = <T extends EventTarget>(target: T, type: string, handler: (event: Event) => void) => {
    target.addEventListener(type, handler);
    undo.push(() => target.removeEventListener(type, handler));
  };

  root.setAttribute("data-motion", "");
  undo.push(() => root.removeAttribute("data-motion"));

  // ---- 平滑捲動
  const lenis = new Lenis({ autoRaf: false, lerp: 0.11, anchors: false });
  lenis.on("scroll", ScrollTrigger.update);
  const tick = (time: number) => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  undo.push(() => {
    gsap.ticker.remove(tick);
    lenis.destroy();
  });

  // 頁內連結：用同一套捲動，結束後把焦點移到目標，鍵盤與報讀軟體才會跟上
  root.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((link) => {
    on(link, "click", (event) => {
      const hash = link.getAttribute("href") ?? "";
      const target = hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
      if (!target) return;
      event.preventDefault();
      const header = root.querySelector<HTMLElement>(".top");
      lenis.scrollTo(target, {
        offset: -(header?.offsetHeight ?? 0) - 8,
        onComplete: () => target.focus({ preventScroll: true }),
      });
      history.replaceState(history.state, "", hash);
    });
  });

  // ---- 動畫（gsap.context：清理時一次還原所有 tween、ScrollTrigger 與行內樣式）
  const context = gsap.context(() => {
    // 主視覺進場。先拿掉「等動畫接手」的隱藏，再立刻把元素設到起始狀態，同一個畫面內完成，不會閃
    html.removeAttribute("data-landing-intro");
    gsap
      .timeline({ defaults: { ease: "power3.out" } })
      .from(".hero-orb", { scale: 0.72, opacity: 0, duration: 1.6, ease: "power2.out" }, 0)
      .from(".hero h1 .chunk", { yPercent: 55, opacity: 0, duration: 0.9, stagger: 0.09 }, 0.15)
      .from(".hero [data-rise]", { y: 18, opacity: 0, duration: 0.8, stagger: 0.1 }, 0.55)
      .from(".hero-phone", { y: 70, opacity: 0, rotate: 8, duration: 1.3 }, 0.3)
      .from(
        [".hero-sage", ".hero-lav"],
        { scale: 0, opacity: 0, duration: 0.9, stagger: 0.12, ease: "back.out(1.6)" },
        0.8,
      );

    // 各段標題逐詞出現，內文跟上
    gsap.utils.toArray<HTMLElement>("section:not(.hero)").forEach((section) => {
      const heading = section.querySelector("h2");
      if (!heading) return;
      const timeline = gsap.timeline({
        defaults: { ease: "power3.out" },
        scrollTrigger: { trigger: heading, start: "top 82%", once: true },
      });
      timeline.from(heading.querySelectorAll(".chunk"), { yPercent: 50, opacity: 0, duration: 0.8, stagger: 0.08 });
      const lede = section.querySelector(".section-lede");
      if (lede) timeline.from(lede, { y: 14, opacity: 0, duration: 0.7 }, 0.25);
    });

    // 週期軌道：捲完整頁，玫瑰光球沿著標誌的軌道剛好繞一圈；天數從 1 走到 28
    const path = root.querySelector<SVGPathElement>(".orbit-path");
    const orb = root.querySelector<SVGGElement>(".orbit-orb");
    const num = root.querySelector<HTMLElement>(".orbit-num");
    if (path && orb && num) {
      const length = path.getTotalLength();
      const initial = { transform: orb.getAttribute("transform") ?? "", day: num.textContent ?? "1" };
      undo.push(() => {
        orb.setAttribute("transform", initial.transform);
        num.textContent = initial.day;
      });
      ScrollTrigger.create({
        start: 0,
        end: "max",
        onUpdate: (self) => {
          const point = path.getPointAtLength(((ORBIT_START + self.progress) % 1) * length);
          orb.setAttribute("transform", `translate(${point.x.toFixed(2)} ${point.y.toFixed(2)})`);
          const day = String(1 + Math.min(27, Math.floor(self.progress * 28)));
          if (num.textContent !== day) num.textContent = day;
        },
      });
    }

    // 目前在哪一段：導覽連結加底線
    gsap.utils.toArray<HTMLAnchorElement>(".top-nav a").forEach((link) => {
      const section = document.getElementById((link.getAttribute("href") ?? "").slice(1));
      if (!section) return;
      undo.push(() => link.removeAttribute("aria-current"));
      ScrollTrigger.create({
        trigger: section,
        start: "top 50%",
        end: "bottom 50%",
        onToggle: (self) =>
          self.isActive ? link.setAttribute("aria-current", "true") : link.removeAttribute("aria-current"),
      });
    });
  }, root);
  undo.push(() => context.revert());

  // ---- 游標只是多加一點位移：只在滑鼠上啟用，視窗失焦或離開主視覺就回到原位
  const hero = root.querySelector<HTMLElement>(".hero");
  if (hero && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    context.add(() => {
      const layers = gsap.utils.toArray<HTMLElement>("[data-depth]", hero).map((el) => ({
        depth: Number(el.dataset.depth),
        x: gsap.quickTo(el, "x", { duration: 0.9, ease: "power3.out" }),
        y: gsap.quickTo(el, "y", { duration: 0.9, ease: "power3.out" }),
      }));
      const move = (nx: number, ny: number) =>
        layers.forEach((layer) => {
          layer.x(nx * layer.depth);
          layer.y(ny * layer.depth);
        });
      const rest = () => move(0, 0);
      on(hero, "pointermove", (event) => {
        const { clientX, clientY } = event as PointerEvent;
        const box = hero.getBoundingClientRect();
        move((clientX - box.left) / box.width - 0.5, (clientY - box.top) / box.height - 0.5);
      });
      on(hero, "pointerleave", rest);
      on(window, "blur", rest);
      on(document, "visibilitychange", () => {
        if (document.hidden) rest();
      });
    });
  }

  // ---- 寬螢幕才有的段落（視窗變窄時 matchMedia 會自己還原）
  const media = gsap.matchMedia(root);
  undo.push(() => media.revert());
  media.add("(min-width: 56rem)", () => {
    // 記錄：文字捲到哪一步，左邊的手機就換到那一步的畫面（一步有兩張圖時，在那一步裡面再切一次）
    const frames = gsap.utils.toArray<HTMLElement>(".record-stage .frame");
    const steps = gsap.utils.toArray<HTMLElement>(".step");
    const show = (index: number) => frames.forEach((frame, i) => frame.classList.toggle("is-on", i === index));
    steps.forEach((step) => {
      const ids = (step.dataset.frame ?? "0").split(",").map(Number);
      ScrollTrigger.create({
        trigger: step,
        start: "top 58%",
        end: "bottom 58%",
        onToggle: (self) => {
          step.classList.toggle("is-on", self.isActive);
          if (self.isActive) show(ids[0]);
        },
        onUpdate: (self) => {
          if (ids.length > 1) show(ids[Math.min(ids.length - 1, Math.floor(self.progress * ids.length))]);
        },
      });
    });

    // 分析：手機固定，長截圖跟著捲動往上走
    const phone = root.querySelector<HTMLElement>(".insights-phone");
    const long = root.querySelector<HTMLElement>(".insights-long");
    if (phone && long) {
      gsap.to(long, {
        y: () => -(long.offsetHeight - phone.clientHeight),
        ease: "none",
        scrollTrigger: {
          trigger: ".insights",
          start: "top top+=96",
          end: "bottom bottom",
          scrub: 0.6,
          invalidateOnRefresh: true,
        },
      });
    }

    // 日曆與影片的手機：進場時輕輕扶正
    gsap.utils.toArray<HTMLElement>([".calendar-phone", ".film-phone"]).forEach((el) => {
      gsap.from(el, {
        y: 60,
        rotate: -4,
        opacity: 0,
        duration: 1.1,
        ease: "power3.out",
        scrollTrigger: { trigger: el, start: "top 85%", once: true },
      });
    });

    return () => {
      show(0);
      steps.forEach((step) => step.classList.remove("is-on"));
    };
  });

  // ---- 字型與圖片載入後版面會變：重新量測
  let alive = true;
  undo.push(() => {
    alive = false;
  });
  const refresh = () => {
    if (alive) ScrollTrigger.refresh();
  };
  void document.fonts?.ready.then(refresh);
  on(window, "load", refresh);
  root.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
    if (!img.complete) on(img, "load", refresh);
  });

  return () =>
    undo
      .splice(0)
      .reverse()
      .forEach((fn) => fn());
}

/**
 * 介紹頁的外層：內容由伺服器畫好傳進來，這裡只負責接上動態效果。
 * 系統要求減少動態效果時什麼都不啟動（頁面維持靜態的完整版）；使用中途切換設定也會跟著啟動或還原。
 */
export function LandingMotion({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);

  // 同步的外部系統：GSAP／ScrollTrigger、Lenis，以及「減少動態效果」的系統設定。
  // 清理：matchMedia.revert() 會呼叫 startMotion 回傳的清理函式（停掉 Lenis、還原動畫、移除事件）。
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => startMotion(root));
    return () => {
      media.revert();
      // 沒有啟動動畫（減少動態效果）時，也不要留著進場用的隱藏
      document.documentElement.removeAttribute("data-landing-intro");
    };
  }, []);

  return (
    <div ref={rootRef} className="landing">
      {children}
    </div>
  );
}
