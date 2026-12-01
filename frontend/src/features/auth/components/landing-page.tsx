import {
  ArrowRightIcon,
  BadgeCheckIcon,
  FileSpreadsheetIcon,
  LightbulbIcon,
  MessageSquareTextIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from "lucide-react";

import { BarList } from "@/components/charts/bar-list-card";
import { DrawnChart } from "@/components/illustrations/drawn-chart";
import { ReceiptPrint } from "@/components/illustrations/receipt-print";
import { CountUp } from "@/components/motion/count-up";
import { SplitFlap } from "@/components/motion/split-flap";
import { MotionSequence } from "@/components/motion/motion-sequence";
import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { StatusSwap } from "@/components/motion/status-swap";
import { Logo, LogoMark } from "@/components/shell/logo";
import { PublicNav } from "@/components/shell/public-nav";
import { Splash } from "@/components/shell/splash";
import { AnswerCard } from "@/components/ui/answer-card";
import { ChatUserBubble } from "@/components/ui/chat-user-bubble";
import { Chip } from "@/components/ui/chip";
import { ConfidenceBar } from "@/components/ui/confidence-bar";
import { Eyebrow } from "@/components/ui/eyebrow";
import { StatusChip } from "@/components/ui/status-chip";
import { formatPercentChange } from "@/lib/format";
import { DRAW_DURATION, DRAW_ON, FADE_UP, GROW_X, STAGGER, type SequenceStep } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { TAGLINE } from "@/components/shell/tagline";

import { HangingBag } from "@/components/illustrations/hanging-bag";
import { TryNowButton } from "./try-now-button";

const BENEFITS = [
  {
    icon: MessageSquareTextIcon,
    title: "Hỏi như nói chuyện",
    text: "Đặt câu hỏi bằng tiếng Việt hàng ngày về doanh thu, sản phẩm hay kênh bán mà không cần biết công thức hay SQL.",
  },
  {
    icon: BadgeCheckIcon,
    title: "Số liệu kiểm chứng được",
    text: "Mỗi câu trả lời đều kèm bảng Xem cách tính, chỉ rõ khoảng thời gian, nguồn file và số dòng dữ liệu đã dùng.",
  },
  {
    icon: LightbulbIcon,
    title: "Gợi ý chiến lược",
    text: "Phát hiện sớm sản phẩm giảm doanh thu, nhu cầu nhập hàng theo mùa và cơ hội tăng giá trị đơn hàng.",
  },
] as const;

/** Steps of "Cách hoạt động"; the visible title is `${n}. ${title}` (DESIGN.md → Screens 1). */
const STEPS = [
  {
    n: 1,
    title: "Tải file Excel, CSV hoặc SQL",
    text: "Xuất file từ máy bán hàng (POS), Shopee, TikTok Shop hoặc sổ bán hàng và kéo thả trực tiếp vào Shopilot.",
    scene: UploadScene,
  },
  {
    n: 2,
    title: "Xác nhận các cột quan trọng",
    text: "Shopilot tự nhận dạng cột ngày đặt, sản phẩm, số lượng, số tiền và gợi ý gộp các sản phẩm trùng tên.",
    scene: ColumnsScene,
  },
  {
    n: 3,
    title: "Hỏi và nhận đề xuất",
    text: "Xem tổng quan doanh thu ngay lập tức, hỏi đáp bằng tiếng Việt và theo dõi các đề xuất hành động cụ thể.",
    scene: AskScene,
  },
] as const;

/* Step scenes: miniature, static excerpts of the real screens (DESIGN.md → Screens 3, 5, 6). */

function UploadScene() {
  return (
    <ul className="flex flex-col gap-sm">
      {[
        {
          file: "DanhSachHoaDon.xlsx",
          chip: (
            <StatusSwap
              from={{ status: "processing", label: "Đang xử lý…" }}
              to={{ status: "success", label: "Đã đọc" }}
              delay={1.1}
            />
          ),
        },
        {
          file: "don-hang-online.csv",
          chip: <StatusChip status="processing" label="Đang xử lý…" />,
        },
      ].map(({ file, chip }) => (
        <li key={file} className="flex items-center justify-between gap-sm">
          <span className="flex min-w-0 items-center gap-sm">
            <FileSpreadsheetIcon className="size-4 shrink-0 text-on-surface-muted" />
            <span className="truncate font-mono text-label-md">{file}</span>
          </span>
          {chip}
        </li>
      ))}
    </ul>
  );
}

function ColumnsScene() {
  return (
    <ul className="flex flex-col gap-sm">
      {[
        { column: "Mã hóa đơn", role: "Mã đơn", confidence: 98 },
        { column: "Tổng sau giảm giá", role: "Số tiền", confidence: 88 },
      ].map(({ column, role, confidence }) => (
        <li key={column} className="flex items-center justify-between gap-sm">
          <span className="flex min-w-0 items-center gap-xs text-label-md">
            <span className="truncate text-on-surface-muted">{column}</span>
            <ArrowRightIcon className="size-3 shrink-0 text-on-surface-muted" />
            <span className="whitespace-nowrap">{role}</span>
          </span>
          <ConfidenceBar value={confidence} className="shrink-0" />
        </li>
      ))}
    </ul>
  );
}

function AskScene() {
  return (
    <div data-anim="ask" className="flex flex-col gap-sm">
      <p className="self-end rounded-lg bg-primary-container px-3 py-xs text-label-md text-on-primary-container">
        Top 5 sản phẩm bán chạy quý này?
      </p>
      <p className="relative flex items-center gap-sm overflow-hidden rounded-md bg-surface py-xs pr-3 pl-4 text-label-md">
        <span
          data-anim="accent"
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1 bg-accent"
        />
        <LightbulbIcon className="size-4 shrink-0 text-primary" />
        Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9
      </p>
    </div>
  );
}

/** Where sellers export their files from, and the formats Shopilot reads (specs F03). */
const SOURCES = ["Máy bán hàng (POS)", "Shopee", "TikTok Shop", "Excel", "CSV", "SQL"] as const;

/** Sample-shop KPIs for the board band (DESIGN.md → Screens 2, Tháng 08/2026). */
const BOARD = [
  { label: "Doanh thu", value: 421_295_000, format: "money", change: 17.0 },
  { label: "Số đơn", value: 5_523, format: "number", change: 12.8 },
  { label: "Giá trị đơn trung bình", value: 76_280, format: "money", change: 3.7 },
  { label: "Số lượng bán", value: 10_470, format: "number", change: 12.3 },
] as const;

/* Landing choreography (DESIGN.md → Shapes & Motion): sections fade up 16px, 80ms apart. */

const HERO_STEPS: readonly SequenceStep[] = [
  { target: "[data-anim=rise] > *", ...FADE_UP, stagger: STAGGER },
  // Product preview: the question, then the answer, then "Xem cách tính"; the bars grow.
  { target: "[data-anim=chat] > *", ...FADE_UP, delay: 0.5, stagger: 0.3 },
  { target: "[data-anim=bars] .bar-fill", ...GROW_X, delay: 1, stagger: 0.15, duration: 0.9 },
];

const BOARD_STEPS: readonly SequenceStep[] = [
  {
    target: "[data-anim=board] > :first-child, [data-anim=board] dl > div",
    ...FADE_UP,
    stagger: STAGGER,
  },
];

const BENEFITS_STEPS: readonly SequenceStep[] = [
  { target: "[data-anim=rise] > *", ...FADE_UP, stagger: STAGGER },
  {
    target: "[data-anim=icon] svg > *",
    ...DRAW_ON,
    draw: true,
    delay: 0.3,
    stagger: STAGGER,
    duration: DRAW_DURATION,
  },
];

const STEPS_STEPS: readonly SequenceStep[] = [
  { target: "[data-anim=rise] > *", ...FADE_UP, stagger: STAGGER },
  {
    target: "[data-anim=arrow]",
    from: { opacity: 0, x: -8 },
    to: { opacity: 1, x: 0 },
    delay: 0.5,
    stagger: 0.15,
  },
  { target: "[role=meter] > div", ...GROW_X, delay: 0.6, stagger: 0.15, duration: 0.9 },
  { target: "[data-anim=ask] > *", ...FADE_UP, delay: 0.6, stagger: 0.3 },
  // The recommendation's ember bar appears last.
  { target: "[data-anim=accent]", from: { scaleY: 0, originY: 0 }, to: { scaleY: 1 }, delay: 1.3 },
];

/** Product preview with the sample question and answer from DESIGN.md → Screens 1 (static). */
function Preview() {
  return (
    <figure
      aria-label="Ví dụ hỏi đáp"
      role="img"
      className="flex flex-col rounded-lg border border-outline-strong bg-surface"
    >
      <div className="flex items-center justify-between gap-md border-b border-outline px-lg py-sm">
        <span className="flex items-center gap-sm text-title-md">
          <LogoMark className="size-5" />
          Hỏi đáp
        </span>
        <span className="text-label-md text-on-surface-muted">Shop mẫu</span>
      </div>
      <div data-anim="chat" className="flex flex-col gap-md bg-background p-lg">
        <ChatUserBubble>Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?</ChatUserBubble>
        <AnswerCard
          meta="Dữ liệu đến 14/09/2026"
          visual={
            <div data-anim="bars" className="rounded-md border border-outline bg-background p-md">
              <BarList
                highlightIndex={1}
                data={[
                  { label: "02/2026", value: 199_205_500 },
                  { label: "08/2026", value: 421_295_000 },
                ]}
              />
            </div>
          }
          onShowCalculation={undefined}
        >
          Doanh thu tháng 08/2026 là{" "}
          <strong>
            <CountUp value={421_295_000} format="money" delay={1} waitForSplash />
          </strong>
          , cao hơn tháng 2/2026 là{" "}
          <strong>
            <CountUp value={222_089_500} format="money" delay={1.1} waitForSplash />
          </strong>{" "}
          (<strong>+111,5%</strong>).
        </AnswerCard>
        <p className="self-end text-title-md text-primary">Xem cách tính</p>
      </div>
    </figure>
  );
}

/** Hairlines between board cells for 1 / 2 / 4 columns (mobile / sm / lg). */
const CELL_BORDERS = [
  "",
  "border-t sm:border-t-0 sm:border-l sm:pl-md lg:pl-lg",
  "border-t lg:border-t-0 lg:border-l lg:pl-lg",
  "border-t sm:border-l sm:pl-md lg:border-t-0 lg:pl-lg",
] as const;

/** The price-board band: the sample shop's month in four lit figures. */
function Board() {
  return (
    <MotionSequence
      as="section"
      steps={BOARD_STEPS}
      aria-label="Ví dụ chỉ số của Shop mẫu"
      className="border-y border-outline bg-surface"
    >
      <div data-anim="board" className={cn(CONTAINER, "flex flex-col gap-md py-xl")}>
        <Eyebrow>Shop mẫu · Tháng 08/2026</Eyebrow>
        <dl className="grid border-outline sm:grid-cols-2 lg:grid-cols-4">
          {BOARD.map(({ label, value, format, change }, i) => {
            const up = change > 0;
            const TrendIcon = up ? TrendingUpIcon : TrendingDownIcon;
            return (
              <div
                key={label}
                className={cn("flex flex-col gap-xs border-outline py-md pr-md", CELL_BORDERS[i])}
              >
                <dt className="text-label-md text-on-surface-muted">{label}</dt>
                <dd
                  className={cn("text-display-number whitespace-nowrap", i === 0 && "text-primary")}
                >
                  <SplitFlap value={value} format={format} />
                </dd>
                <dd
                  className={cn(
                    "flex items-center gap-xs text-label-md tabular-nums",
                    up ? "text-success" : "text-danger",
                  )}
                >
                  <TrendIcon className="size-4 shrink-0" aria-hidden="true" />
                  {formatPercentChange(change)} so với tháng trước
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </MotionSequence>
  );
}

const CONTAINER = "mx-auto w-full max-w-[1280px] px-md sm:px-lg xl:px-xl";

/** Trang chủ (public): hero with "Dùng thử ngay", benefits and how it works (F02, DESIGN.md → Screens 1). */
export function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SmoothScroll />
      <Splash />
      <PublicNav />
      <main className="flex flex-1 flex-col">
        <MotionSequence
          as="section"
          steps={HERO_STEPS}
          waitForSplash
          aria-labelledby="hero-title"
          className={cn(CONTAINER, "relative flex flex-col gap-xxl py-3xl")}
        >
          <HangingBag
            files
            className="pointer-events-none absolute top-0 right-lg hidden w-36 lg:block xl:right-xl"
          />
          <div data-anim="rise" className="relative flex flex-col gap-lg">
            <Eyebrow>{TAGLINE}</Eyebrow>
            <h1 id="hero-title" className="text-headline-lg">
              Nhà phân tích dữ liệu riêng cho cửa hàng của bạn
            </h1>
          </div>
          <div className="grid items-start gap-xxl lg:grid-cols-12">
            <div data-anim="rise" className="flex flex-col gap-xl lg:col-span-5 lg:pt-lg">
              <p className="max-w-[46ch] text-body-lg text-on-surface-muted">
                Tải file bán hàng lên, hỏi bằng tiếng Việt, nhận câu trả lời đúng từng đồng và gợi ý
                nên làm gì tiếp theo.
              </p>
              <TryNowButton
                className="w-full sm:w-64"
                caption="Không cần đăng ký · Có sẵn dữ liệu mẫu"
              />
              <div className="flex flex-col gap-sm border-t border-outline pt-lg">
                <p className="text-label-md text-on-surface-muted">Đọc được file từ</p>
                <ul className="flex flex-wrap gap-sm">
                  {SOURCES.map((source) => (
                    <li key={source}>
                      <Chip className="border border-outline bg-transparent">{source}</Chip>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div data-anim="rise" className="relative lg:col-span-7">
              <Preview />
            </div>
          </div>
        </MotionSequence>

        <Board />

        <MotionSequence
          as="section"
          steps={BENEFITS_STEPS}
          aria-labelledby="benefits-title"
          className={cn(CONTAINER, "grid gap-xxl py-3xl lg:grid-cols-12")}
        >
          <div data-anim="rise" className="flex flex-col gap-md lg:col-span-4">
            <Eyebrow>Lợi ích</Eyebrow>
            <h2 id="benefits-title" className="text-headline-md text-balance">
              Hỏi về cửa hàng như hỏi một người hiểu số liệu
            </h2>
            <DrawnChart className="mt-lg hidden w-full max-w-[320px] lg:block" />
          </div>
          <ul data-anim="rise" className="flex flex-col border-t border-outline lg:col-span-8">
            {BENEFITS.map(({ icon: Icon, title, text }) => (
              <li
                key={title}
                className="grid gap-md border-b border-outline py-lg sm:grid-cols-[48px_1fr_1.4fr] sm:items-start"
              >
                <span
                  data-anim="icon"
                  className="inline-flex size-10 items-center justify-center rounded-md border border-outline-strong text-primary"
                >
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="text-title-md sm:pt-sm">{title}</h3>
                <p className="text-body-md text-on-surface-muted sm:pt-sm">{text}</p>
              </li>
            ))}
          </ul>
        </MotionSequence>

        <MotionSequence
          as="section"
          steps={STEPS_STEPS}
          aria-labelledby="how-it-works"
          className="bg-signal text-on-signal"
        >
          <div className={cn(CONTAINER, "flex flex-col gap-xxl py-3xl")}>
            <div className="flex items-end justify-between gap-xl">
              <div data-anim="rise" className="flex flex-col gap-md">
                <Eyebrow tone="inverse">3 bước</Eyebrow>
                <h2 id="how-it-works" className="text-headline-lg">
                  Cách hoạt động
                </h2>
              </div>
              <ReceiptPrint className="-mb-xl hidden w-28 shrink-0 md:block" />
            </div>
            <ol data-anim="rise" className="grid grid-cols-1 gap-xl md:grid-cols-3">
              {STEPS.map(({ n, title, text, scene: Scene }) => (
                <li
                  key={n}
                  className="relative flex min-w-0 flex-col rounded-lg border border-outline bg-surface text-on-surface"
                >
                  <div className="flex items-center gap-md p-lg">
                    <span
                      aria-hidden="true"
                      className="inline-flex size-12 shrink-0 items-center justify-center rounded-md border border-outline-strong text-display-number text-primary"
                    >
                      {n}
                    </span>
                    <h3 className="text-title-md">
                      <span className="sr-only">{n}. </span>
                      {title}
                    </h3>
                  </div>
                  <div
                    aria-hidden="true"
                    className="flex min-h-28 flex-col justify-center border-y border-outline bg-background px-lg py-md"
                  >
                    <Scene />
                  </div>
                  <p className="p-lg text-body-md text-on-surface-muted">{text}</p>
                  {n < STEPS.length ? (
                    <span
                      data-anim="arrow"
                      aria-hidden="true"
                      className="absolute top-1/2 -right-7 z-10 hidden size-6 -translate-y-1/2 items-center justify-center rounded-full bg-on-signal text-signal md:flex"
                    >
                      <ArrowRightIcon className="size-4" />
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        </MotionSequence>
      </main>
      <footer className="border-t border-outline">
        <div
          className={cn(
            CONTAINER,
            "flex flex-wrap items-center justify-between gap-md py-xl text-label-md text-on-surface-muted",
          )}
        >
          <Logo />
          <p>{TAGLINE}</p>
        </div>
      </footer>
    </div>
  );
}
