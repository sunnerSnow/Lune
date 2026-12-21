import Image from "next/image";
import Link from "next/link";
import { BrandLockup, RING } from "@/components/ui/brand-mark";
import { Orb } from "@/components/ui/orb";
import { LandingMotion } from "./landing-motion";
import "./landing.css";

/** 截圖都是 1170 × 2532 的手機畫面（示範帳號的範例資料），放在 public/landing/ */
const SHOT = { width: 1170, height: 2532 } as const;
/** 手機外框最寬約 21rem；窄螢幕約佔八成寬 */
const SHOT_SIZES = "(min-width: 56rem) 340px, 80vw";

/**
 * 允許動態效果時，先標記「主視覺等動畫接手」（見 landing.css 的 data-landing-intro）。
 * 放在內容前面，瀏覽器畫出主視覺之前就會執行；內容是寫死的字串，沒有使用者輸入。
 */
const INTRO_SCRIPT =
  'if(matchMedia("(prefers-reduced-motion: no-preference)").matches)document.documentElement.setAttribute("data-landing-intro","")';

/**
 * 逐詞出現的標題：完整的句子給報讀軟體（sr-only），拆開的詞只給眼睛看。
 * 沒有動畫時看起來就是一般的標題。
 */
function Chunks({ parts }: { parts: string[] }) {
  return (
    <>
      <span className="sr-only">{parts.join("")}</span>
      <span aria-hidden="true">
        {parts.map((part) => (
          <span key={part} className="chunk">
            {part}
          </span>
        ))}
      </span>
    </>
  );
}

const STEPS = [
  {
    frames: "0",
    title: "打開「記錄今天」",
    body: "首頁的按鈕點一下，面板就在手指旁邊。忘了記的那天，改日期就能補登。",
    shot: "sheet-0",
    alt: "記錄今天的面板：日期已帶入今天，下面是經血量、症狀、心情與備註。",
  },
  {
    frames: "1",
    title: "選經血量",
    body: "無、少量、普通、大量，點一顆就好。",
    shot: "sheet-1",
    alt: "經血量選了「普通」。",
  },
  {
    frames: "2,3",
    title: "點症狀",
    body: "可以複選。今天沒有不舒服，就選「無症狀」。",
    shot: "sheet-2",
    alt: "症狀選了「經痛」和「疲勞」。",
  },
  {
    frames: "4",
    title: "選心情，儲存",
    body: "同一天再存一次是更新，不會多出一筆。",
    shot: "sheet-3",
    alt: "心情選了「平靜」，下方是儲存按鈕。",
  },
] as const;

/** 左邊固定手機依序疊放的畫面（動態效果啟用時才顯示；純裝飾，說明文字在各步驟裡） */
const STAGE_FRAMES = ["sheet-0", "sheet-1", "sheet-1b", "sheet-2", "sheet-3"] as const;

const PROMISES = [
  ["不賣資料，不放廣告", "健康紀錄不會提供給 AI 或其他第三方分析，也沒有安裝網站分析工具。"],
  ["只存在你的帳號底下", "資料庫逐筆隔離：別的帳號讀不到你的紀錄。"],
  ["通知內容保持中性", "提醒只寫「Luné」和一句不提經期的話，鎖定畫面被看到也沒關係。"],
  ["網址只帶日期", "症狀、經血量和備註不會出現在網址或行事曆匯出裡。"],
  ["帶得走，也刪得掉", "隨時可以匯出全部資料（JSON、CSV），也可以刪除帳號，紀錄會一起刪除。"],
] as const;

const MORE = [
  ["多個 Profile", "同一個帳號可以分開記自己、媽媽或妹妹，紀錄與預測完全分開。"],
  ["提醒", "預測快到了，或很久沒記錄時，輕輕提醒一次。"],
  ["加入行事曆", "把下一次的預測匯出成行事曆事件，名稱可以選中性的。"],
  ["加到主畫面", "不用下載，從瀏覽器加到手機主畫面就像 app 一樣開。"],
] as const;

/** 對外介紹頁：還沒登入的人看到的首頁。內容都在伺服器畫好，動態效果由 LandingMotion 接上 */
export function Landing() {
  return (
    <LandingMotion>
      <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
      <a className="skip" href="#main">
        跳到主要內容
      </a>

      <header className="top">
        <a className="brand" href="#top" aria-label="Luné，回到頁面最上方">
          <BrandLockup size={32} idPrefix="landing-top" />
        </a>
        <nav className="top-nav" aria-label="頁面段落">
          <a href="#record">記錄</a>
          <a href="#calendar">日曆</a>
          <a href="#insights">分析</a>
          <a href="#privacy">隱私</a>
        </nav>
        <Link className="oval oval-sm" href="/login">
          開始記錄
        </Link>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="hero" id="top" tabIndex={-1}>
          <span aria-hidden="true" className="orb orb-rose orb-soft hero-orb" data-depth="18" />
          <span aria-hidden="true" className="orb orb-sage orb-glow hero-sage" data-depth="-28" />
          <span aria-hidden="true" className="orb orb-lavender orb-glow hero-lav" data-depth="-14" />

          <div className="hero-copy">
            <h1>
              <Chunks parts={["輕輕", "記下，", "慢慢", "看懂", "自己"]} />
            </h1>
            <p className="lede" data-rise>
              Luné 是手機優先的生理期紀錄工具。打開就知道今天是週期第幾天，點幾下記好經血量、症狀與心情。
            </p>
            <div className="hero-actions" data-rise>
              <Link className="oval oval-solid oval-lg" href="/login">
                開始記錄
              </Link>
              <a className="text-link" href="#film">
                先看 30 秒介紹
              </a>
            </div>
            <p className="fine" data-rise>
              用 Email 註冊，在瀏覽器裡就能用。不是醫療診斷工具，也不是避孕工具。
            </p>
          </div>

          <figure className="phone hero-phone" data-depth="8">
            <Image
              src="/landing/dashboard.webp"
              {...SHOT}
              sizes={SHOT_SIZES}
              loading="eager"
              fetchPriority="high"
              alt="Luné 首頁：大光球上寫著週期第 13 天，旁邊標示下次經期的預測日期，下方是開始生理期、記錄今天、補登三個按鈕。"
            />
          </figure>
        </section>

        <section className="record" id="record" tabIndex={-1} aria-labelledby="landing-record">
          <div className="record-stage" aria-hidden="true">
            <div className="phone">
              {STAGE_FRAMES.map((name, index) => (
                <Image
                  key={name}
                  className={index === 0 ? "frame is-on" : "frame"}
                  src={`/landing/${name}.webp`}
                  {...SHOT}
                  sizes={SHOT_SIZES}
                  alt=""
                />
              ))}
            </div>
          </div>

          <div className="record-copy">
            <h2 id="landing-record">
              <Chunks parts={["點幾下，", "就記好", "今天"]} />
            </h2>
            <p className="section-lede">只有日期必填，而且已經幫你帶好今天。其他想記多少就記多少。</p>
            <ol className="steps">
              {STEPS.map((step) => (
                <li key={step.title} className="step" data-frame={step.frames}>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                  <figure className="phone step-shot">
                    <Image
                      src={`/landing/${step.shot}.webp`}
                      {...SHOT}
                      sizes="(min-width: 56rem) 240px, 272px"
                      alt={step.alt}
                    />
                  </figure>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="calendar" id="calendar" tabIndex={-1} aria-labelledby="landing-calendar">
          <div className="calendar-copy">
            <h2 id="landing-calendar">
              <Chunks parts={["實際", "和預測，", "分得", "清楚"]} />
            </h2>
            <p className="section-lede">你記下的經期是實心光球，預測是虛線圈。預測只標下一次，依過去的紀錄估算。</p>
            <ul className="legend">
              <li>
                <Orb color="rose" glow className="key-orb" />
                <span>
                  <b>實心光球</b>已經記下的經期
                </span>
              </li>
              <li>
                <span className="orb orb-predicted key-orb" aria-hidden="true" />
                <span>
                  <b>虛線圈</b>預測的經期，只是估算
                </span>
              </li>
              <li>
                <span className="key-dotted" aria-hidden="true">
                  28
                </span>
                <span>
                  <b>點狀底線</b>可能開始的那幾天
                </span>
              </li>
              <li>
                <span className="key-dot" aria-hidden="true" />
                <span>
                  <b>小圓點</b>那天有身體紀錄
                </span>
              </li>
            </ul>
            <p className="note">
              有填預設週期，預測就是一個日期；沒填，會先用你的實際平均或 30 天估算，並給出可能的區間。
            </p>
          </div>
          <figure className="phone calendar-phone">
            <Image
              src="/landing/calendar.webp"
              {...SHOT}
              sizes={SHOT_SIZES}
              alt="生理日曆：11 月 1 到 5 日是實心光球，11 月 30 日到 12 月 4 日是虛線圈的預測經期，28、29 日有點狀底線。"
            />
          </figure>
        </section>

        <section className="insights" id="insights" tabIndex={-1} aria-labelledby="landing-insights">
          <div className="insights-stage">
            {/* 沒有動畫時這個畫面可以自己捲，所以要能用鍵盤聚焦 */}
            <div className="phone insights-phone" tabIndex={0} role="group" aria-label="週期分析畫面，可以捲動查看">
              <Image
                className="insights-long"
                src="/landing/analytics-full.webp"
                width={1170}
                height={6258}
                sizes={SHOT_SIZES}
                alt="週期分析：已記錄 5 次週期、平均週期 29 天、平均經期 5 天；下面是最近幾次經期的間隔、週期長度趨勢，以及症狀與心情出現的天數。"
              />
            </div>
          </div>
          <div className="insights-copy">
            <h2 id="landing-insights">
              <Chunks parts={["紀錄", "越多，", "越看得懂", "自己"]} />
            </h2>
            <p className="section-lede">平均週期、平均經期、每一次相隔幾天，還有這段期間哪些症狀和心情最常出現。</p>
            <dl className="facts">
              <div>
                <dt>不拿預設值充數</dt>
                <dd>平均只用你自己的紀錄算。資料還不夠，就直接說不夠。</dd>
              </div>
              <div>
                <dt>漏記的看得出來</dt>
                <dd>間隔太短或太長的那次會標出來，不列入平均。</dd>
              </div>
              <div>
                <dt>只整理，不診斷</dt>
                <dd>出血量、疼痛或週期變化讓你擔心時，建議諮詢醫療專業人員。</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="film" id="film" tabIndex={-1} aria-labelledby="landing-film">
          <div className="film-copy">
            <h2 id="landing-film">
              <Chunks parts={["30 秒", "看完\u00a0", "Luné"]} />
            </h2>
            <p className="section-lede">從打開首頁、記下今天，到日曆和分析。影片沒有聲音。</p>
          </div>
          <figure className="phone film-phone">
            <video
              controls
              playsInline
              muted
              preload="none"
              poster="/landing/film-poster.webp"
              width={720}
              height={1280}
              aria-label="Luné 介紹影片，30 秒，沒有聲音"
            >
              <source src="/landing/lune-intro.mp4" type="video/mp4" />
              你的瀏覽器無法播放影片。上面幾段的截圖是同樣的內容。
            </video>
          </figure>
        </section>

        <section className="privacy" id="privacy" tabIndex={-1} aria-labelledby="landing-privacy">
          <h2 id="landing-privacy">
            <Chunks parts={["你的", "資料", "只屬於", "你"]} />
          </h2>
          <ul className="promises">
            {PROMISES.map(([title, body]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="more" aria-labelledby="landing-more">
          <h2 id="landing-more">
            <Chunks parts={["還有", "這些"]} />
          </h2>
          <dl className="more-list">
            {MORE.map(([title, body]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="closing" aria-labelledby="landing-closing">
          <Orb color="rose" soft className="closing-orb" />
          <h2 id="landing-closing">
            <Chunks parts={["從今天", "開始", "記"]} />
          </h2>
          <p className="section-lede">記第一次經期之後，首頁就會告訴你今天是週期第幾天。</p>
          <Link className="oval oval-solid oval-lg" href="/login">
            開始記錄
          </Link>
          <p className="fine">
            已經有帳號？<Link href="/login">登入</Link>
          </p>
        </section>
      </main>

      <footer className="foot">
        <BrandLockup size={28} idPrefix="landing-foot" className="foot-brand" />
        <p>輕輕記下，慢慢看懂自己</p>
        <p className="fine">
          預測依過去紀錄估算，不作為避孕或醫療判斷依據。若出血量、疼痛或週期變化讓你擔心，建議諮詢醫療專業人員。
        </p>
        <nav aria-label="條款">
          <Link href="/privacy">隱私權政策</Link>
          <Link href="/terms">使用條款</Link>
        </nav>
      </footer>

      {/* 週期軌道：捲完這一頁，玫瑰光球剛好繞標誌的軌道一圈（裝飾；軌道形狀與 BrandMark 共用 RING） */}
      <div className="orbit" aria-hidden="true">
        <svg viewBox="0 0 100 100" width="100" height="100" focusable="false">
          <defs>
            <radialGradient id="landing-orbit-a" cx=".7" cy=".3" r=".5">
              <stop offset="0" stopColor="#E2506E" />
              <stop offset="1" stopColor="#E2506E" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="landing-orbit-b" cx=".28" cy=".72" r=".55">
              <stop offset="0" stopColor="#F4B49E" />
              <stop offset="1" stopColor="#F4B49E" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="landing-orbit-c" cx=".34" cy=".28" r=".56">
              <stop offset="0" stopColor="#EA9CC8" />
              <stop offset="1" stopColor="#EA9CC8" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="landing-orbit-l" cx=".62" cy=".46" r=".45">
              <stop offset="0" stopColor="#9FDDB4" />
              <stop offset="1" stopColor="#9FDDB4" stopOpacity="0" />
            </radialGradient>
          </defs>
          <g transform="rotate(-22 50 52)">
            <path className="orbit-path" d={RING} fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
            <g className="orbit-orb" transform="translate(69 31.5)">
              <circle r="9.5" fill="#EE8DA2" />
              <circle r="9.5" fill="url(#landing-orbit-c)" />
              <circle r="9.5" fill="url(#landing-orbit-b)" />
              <circle r="9.5" fill="url(#landing-orbit-a)" />
            </g>
          </g>
          <circle cx="22" cy="72" r="3.6" fill="#E8E89C" />
          <circle cx="22" cy="72" r="3.6" fill="url(#landing-orbit-l)" />
        </svg>
        <p className="orbit-day">
          第 <b className="orbit-num">1</b> 天
        </p>
      </div>
    </LandingMotion>
  );
}
