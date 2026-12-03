---
version: alpha
name: Shopilot
description: >-
  "Bảng điện ở quầy" design system for Shopilot: the price board behind a Vietnamese shop
  counter — brand-ink panels, signage capitals, one ember-orange light; light and dark themes.
  For Shopilot, a desktop-first web app where
  Vietnamese small-business owners upload sales files, ask questions about their business in
  Vietnamese, and receive verifiable answers and strategy recommendations.
colors:
  # Light theme values (default). Dark theme values are in Colors → Themes and in
  # frontend/src/styles/globals.css ([data-theme="dark"]).
  primary: "#B84D08"
  primary-hover: "#9C4107"
  primary-container: "rgba(232,101,15,0.10)"
  on-primary: "#FFFFFF"
  on-primary-container: "#9C4107"
  accent: "#B84D08"
  accent-container: "rgba(232,101,15,0.10)"
  on-accent-container: "#9C4107"
  signal: "#FF8A3D"
  on-signal: "#14213D"
  success: "#116B33"
  success-container: "rgba(17,107,51,0.10)"
  danger: "#B8233C"
  danger-container: "rgba(184,35,60,0.08)"
  warning: "#B84D08"
  background: "#F4F6FA"
  surface: "#FFFFFF"
  surface-muted: "#E9EDF4"
  on-surface: "#14213D"
  on-surface-muted: "#5B6475"
  outline: "rgba(20,33,61,0.12)"
  outline-strong: "rgba(20,33,61,0.24)"
  chart-1: "#B84D08"
  chart-2: "#14213D"
  chart-3: "#6B7FA8"
  chart-4: "#F2A46D"
  chart-5: "#B9C2D3"
  logo-body: "#14213D"
  logo-arrow: "#FF8A3D"
  logo-pilot: "#E8650F"
typography:
  display-number:
    fontFamily: JetBrains Mono
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.02em
    fontFeature: '"tnum" 1'
  headline-lg:
    fontFamily: Space Grotesk
    fontSize: clamp(36px, 5.6vw, 80px)
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: -0.035em
    textTransform: uppercase
  headline-md:
    fontFamily: Space Grotesk
    fontSize: 26px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.02em
    textTransform: uppercase
  eyebrow:
    fontFamily: Space Grotesk
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.12em
    textTransform: uppercase
  wordmark:
    fontFamily: Space Grotesk
    fontSize: clamp(56px, 14vw, 104px)
    fontWeight: 700
    lineHeight: 1
    letterSpacing: -0.03em
  logo:
    fontFamily: Space Grotesk
    fontSize: 26px
    fontWeight: 700
    lineHeight: 1
    letterSpacing: -0.03em
  title-md:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
  body-md:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
  body-lg:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: 400
    lineHeight: 26px
  label-md:
    fontFamily: Be Vietnam Pro
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.01em
  code-sm:
    fontFamily: JetBrains Mono
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
rounded:
  sm: 4px
  md: 4px
  lg: 4px
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
  3xl: 96px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.title-md}"
    rounded: "{rounded.md}"
    padding: 10px 16px
    height: 40px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.md}"
    padding: 10px 16px
    height: 40px
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: 10px 16px
    height: 40px
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    padding: 10px 12px
    height: 40px
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.lg}"
    padding: 24px
  kpi-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.display-number}"
    rounded: "{rounded.lg}"
    padding: 20px
  top-nav:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface-muted}"
    typography: "{typography.title-md}"
    height: 64px
    padding: 0 32px
  nav-item:
    textColor: "{colors.on-surface-muted}"
    typography: "{typography.title-md}"
    padding: 20px 4px
  nav-item-active:
    textColor: "{colors.on-surface}"
    typography: "{typography.title-md}"
    padding: 20px 4px
  page-header:
    backgroundColor: "{colors.background}"
    textColor: "{colors.on-surface}"
    typography: "{typography.headline-md}"
    padding: 24px 0 16px
  demo-banner:
    backgroundColor: "{colors.accent-container}"
    textColor: "{colors.on-accent-container}"
    typography: "{typography.body-md}"
    padding: 10px 24px
  chip:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-md}"
    rounded: "{rounded.full}"
    padding: 4px 10px
  chat-user-bubble:
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.on-primary-container}"
    typography: "{typography.body-md}"
    rounded: "{rounded.lg}"
    padding: 12px 16px
  answer-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.lg}"
    padding: 16px 20px
  calculation-panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    width: 400px
    padding: 24px
  code-block:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.on-surface}"
    typography: "{typography.code-sm}"
    rounded: "{rounded.md}"
    padding: 12px
  recommendation-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.lg}"
    padding: 20px 24px
  badge-confidence-high:
    backgroundColor: "{colors.success-container}"
    textColor: "{colors.success}"
    typography: "{typography.label-md}"
    rounded: "{rounded.full}"
    padding: 2px 8px
  badge-confidence-medium:
    backgroundColor: "{colors.accent-container}"
    textColor: "{colors.on-accent-container}"
    typography: "{typography.label-md}"
    rounded: "{rounded.full}"
    padding: 2px 8px
  badge-confidence-low:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.on-surface-muted}"
    typography: "{typography.label-md}"
    rounded: "{rounded.full}"
    padding: 2px 8px
  table-header:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.on-surface-muted}"
    typography: "{typography.label-md}"
    padding: 10px 16px
  table-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    padding: 12px 16px
    height: 48px
  drop-zone:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface-muted}"
    rounded: "{rounded.lg}"
    padding: 48px
---

# Shopilot — Design System

## Overview

Shopilot is a "personal data analyst" for Vietnamese shop owners: they upload Excel/CSV/SQL sales files, ask questions in everyday Vietnamese ("Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?"), and get answers that are correct to the last đồng, with a "Xem cách tính" view and strategy recommendations.

**Users:** non-technical small-business owners aged 25–45, comfortable with Excel and phones, often busy. They must feel in control and never confused.

**Concept — "Bảng điện ở quầy":** the price board behind a Vietnamese shop counter (gold shops, phone shops, pharmacies). Panels in the brand ink `#14213D`, signage capitals in the brand font for headings, and one ember-orange light — the arrow of the Shopilot bag mark — that lights only the figure or action that matters. Two themes: light "Giấy hóa đơn" (receipt paper) and dark "Bảng đêm" (the board after closing time). The landing intro is the shop's roller shutter (cửa cuốn) rolling up at opening time.

**Personality:** trustworthy, calm, clear, quietly confident. Numbers are the hero; decoration is minimal.

**Platform:** responsive web app that works on every screen width from 360px up. The layout is fluid: widths are percentages and grid columns, never fixed page widths. Screens are designed on a 1440px desktop canvas first (the main use case), then adapted at the breakpoints in Layout.

**Language:** every interface string is Vietnamese, written exactly as given in this file. Numbers use Vietnamese format: `182.450.000đ`, `182,5 triệu`, `+12,3%`, dates `15/11/2026`.

## Colors

Raw palette in `frontend/src/styles/globals.css`: `:root` holds the light theme and `[data-theme="dark"]` the dark theme; both map onto the same semantic tokens, so components never carry theme-specific classes.

### Themes

| Name | Light | Dark | Role |
|---|---|---|---|
| Board | `#F4F6FA` | `#0E172B` | Page background (`background`) |
| Panel | `#FFFFFF` | `#14213D` | Panels, nav, cards (`surface`) |
| Slate | `#E9EDF4` | `#1C2B4D` | Inputs, table heads, hover (`surface-muted`) |
| Ember | `#B84D08` | `#FF8A3D` | The one accent (`primary`): primary button, active-tab underline, links, focus ring, chart-1, eyebrow square |
| Signal | `#FF8A3D` | `#8A3A10` | The one full-width band ("Cách hoạt động"); `on-signal` text is ink `#14213D` (light) / `#EEF1F6` (dark). In dark mode the band dims to glowing embers so it never glares on the ink board |
| Ink | `#14213D` | `#EEF1F6` | Primary text (`on-surface`) |
| Fog | `#5B6475` | `#9AA6BC` | Muted text (`on-surface-muted`) |
| Hairline | ink 12% | white 10% | 1px borders (`outline`); `outline-strong` is 24% / 20% |

- **Theme choice:** follows the OS setting until the user picks one with the sun/moon button at the right of both top navs ("Chuyển sang giao diện tối" / "Chuyển sang giao diện sáng"); the choice is saved in `localStorage` (`shopilot:theme`) and applied before first paint.
- **Theme switch motion:** the new theme spreads as a circle from the button over the old one (View Transitions, 560ms, `--ease-board`); browsers without View Transitions cross-fade colors for 300ms; reduced motion switches instantly.
- **One accent.** Ember is used sparingly: one primary button per area, the active nav underline, links, highlights and recommendations (ember-tinted `accent-container`). In light mode it is darkened from the brand `#E8650F` to `#B84D08` so it meets AA as text on paper.
- **Status (functional, not decorative):** `success` light `#116B33` / dark `#4ADE80`; `danger` light `#B8233C` / dark `#FF6B85` (kept pink-red so it never reads as the ember accent). Status badges always carry text, with a small dot.
- **Charts:** `chart-1` (ember) to `chart-5` in order; a single-series chart uses only `chart-1`.
- All text/background pairs meet WCAG AA in both themes (lowest: danger on danger-container, dark, 5.0:1).

### Logo

Source files in `frontend/public/brand/` (`shopilot-mark.svg` for light backgrounds, `shopilot-mark-on-dark.svg`, `shopilot-mark-mono.svg`, `shopilot-app-icon.svg`); the favicon is `frontend/src/app/icon.svg`. In the UI the mark and wordmark are the `Logo` component, colored by the `logo-*` tokens so they switch with the theme: bag body ink `#14213D` (white on dark), arrow `#FF8A3D`, wordmark "Sho" in body color + "pilot" in `#E8650F` (light) / `#FF8A3D` (dark), Space Grotesk 700, −0.03em. Lockup geometry is set in em of the wordmark size (nav: 26px): mark 1.23em, gap 0.27em, and the wordmark sits 0.14em low so its baseline lands on the bottom of the bag body and its cap height matches the body. Under 640px the public nav shows the mark only.

## Typography

- **Display: Space Grotesk** (500/700, Vietnamese subset) — the brand font of the wordmark — for `headline-lg`, `headline-md` and `eyebrow`: bold, uppercase, tight tracking. Line height stays ≥ 1.1 so stacked Vietnamese diacritics on capitals (Ổ, Ữ, Ề) never collide. The `wordmark`/`logo` roles keep the brand's mixed case.
- **Body: Be Vietnam Pro** for everything else (`title-md`, `body-*`, `label-md`), chosen for clean Vietnamese diacritics at small sizes. Body text is never uppercase.
- **Mono: JetBrains Mono** for `display-number` (KPI values, tabular figures), IDs and SQL in "Cách tính".
- Numbers inside sentences are bold.

## Layout

- **App shell (all signed-in screens): top navigation only. There is NO sidebar anywhere.**
  - `top-nav`: a full-width `surface` (cabinet) bar, 64px high, sticky, with a 1px `outline` bottom border. Left: logo "Shopilot". Next to the logo, horizontal nav tabs "Tổng quan", "Hỏi đáp", "Đề xuất", "Dữ liệu" (text only, 32px apart). The active tab (`nav-item-active`) has `on-surface` text and a 2px ember underline aligned with the bar's bottom edge. Right side: primary button "Tải dữ liệu", then a workspace menu showing "Shop mẫu" with a chevron; it opens a dropdown with "Đăng xuất".
  - For demo users, the `demo-banner` spans the full width directly under the top nav: "Bạn đang dùng dữ liệu mẫu" + link "Đăng ký để lưu dữ liệu của bạn".
  - Below that, the page content is centered with a max width of 1280px. Each page starts with a `page-header`: page title on the left and page-level controls on the right (e.g. the period picker on Tổng quan).
- **Fluid grid:** 12-column content grid, 16px gaps between cards, 8px base spacing. Content fills the available width up to the 1280px max; on wider screens it stays centered with equal side margins (it never stretches further, so lines and charts stay readable).
- **Breakpoints** (same as Tailwind defaults). **MVP scope: only the laptop and desktop rows (≥ 1024px) are built, checked at 1440px. Mobile and tablet rows are planned for after the MVP (P1).**

| Width | Name | Page padding | Navigation | Grid behavior |
|---|---|---|---|---|
| < 640px | mobile | 16px | Fixed bottom tab bar with the four items (icon + label); top nav keeps only the logo, an upload icon button and the workspace menu | 1 column; KPI cards 2 per row; tables scroll horizontally inside their card |
| 640–1023px | tablet | 24px | Top nav with the four tabs; "Tải dữ liệu" becomes an icon button; workspace menu shows an avatar only | KPI cards 2 per row; chart cards full width, stacked |
| 1024–1279px | laptop | 24px | Full top nav | KPI cards 4 per row; wide chart 8 cols + companion 4 cols |
| ≥ 1280px | desktop | 32px | Full top nav | Same as laptop, content capped at 1280px and centered |

- **Charts** always take 100% of their card's width and keep a fixed height (240–280px); they never overflow horizontally.
- **Chat:** centered column, max 760px, fluid below that. On laptop and desktop the "Cách tính" panel opens on the right at 400px and pushes the chat left; under 1024px (P1) it opens as a full-height sheet over the chat (from the bottom on mobile).
- **Text:** long Vietnamese labels wrap instead of being truncated; numbers never wrap.
- **Scrollbar:** the page always reserves the scrollbar's space (`scrollbar-gutter: stable`), so switching between a short and a long view never shifts the layout sideways.
- **Touch (P1):** under 1024px, every interactive element has a hit area of at least 44×44px.

## Elevation & Depth

Flat. Borders instead of shadows: cards use a 1px `outline` hairline; dropdowns, the "Cách tính" panel and dialogs use a 1px `outline-strong` ring (`shadow-overlay`). Dialogs dim the page with a scrim (ink 45% light, 72% dark). No gradients (the shutter's slat lines, on the splash and the Đăng nhập / Đăng ký panel, are the only repeating pattern), no glassmorphism.

## Shapes & Motion

- **One radius rule:** 4px on every box (cards, panels, dialogs, buttons, inputs); `rounded.full` only for dots, chips, badges and the chat send button. Recommendation cards have a 4px ember bar on the left edge. Icons are Lucide outline, 20px in navigation, 16px inline.
- **Spacing:** 8px scale (8, 16, 24, 32, 48, 96); 4px is the only half-step.
- **Easing:** one curve, `cubic-bezier(0.16, 1, 0.3, 1)` (`--ease-board`), for every transition.
- **Splash (Trang chủ only):** ~2.7s on every load of Trang chủ (reload included), never shown with reduced motion; a click anywhere, any key or "Bỏ qua" skips it. Sequence: the bag mark appears and "Shopilot" lights up letter by letter; then the shared "p" duplicates — a copy slides out of it and grows into a capital "P" while "ilot" moves aside, so the name opens into "Shop Pilot" (the original "p" turns ink and joins "Shop"; "Pilot" stays ember); an ember line draws under the lockup and the tagline "Hỏi đúng. Bán chắc." lights up below it; the roller shutter rolls up into the hero.
- **Landing motion (Trang chủ only, Motion library):** every section's content fades up once as it scrolls into view (16px, 800ms, items 80ms apart); the hero waits until the splash shutter starts rolling up. Hero object: the Shopilot bag in line art hangs on a string at the top right of the hero (desktop only); its strokes draw on (string, handle, bag, rising arrow, then the ember bar last), then it sways ±1.5° around the hanging point (5s loop) and drifts with scroll (parallax). Product preview: the question, the answer and "Xem cách tính" appear one after another, the two bars grow, and the answer's amounts count up once. The board band's four KPIs flip like a split-flap price board, digits settling left to right (70ms per flip). Benefit icons draw on. "Cách hoạt động": the cards fade up, the arrows slide in, "DanhSachHoaDon.xlsx" changes from "Đang xử lý…" to "Đã đọc", the confidence bars fill, and the recommendation's ember bar appears last; the scenes end in the static state described in Screens 1. Only transform and opacity animate (plus stroke offsets and counting digits), with no layout shift; final states render on the server. Wheel and anchor scrolling glide with inertia (Lenis, 1.1s, `--ease-board`); touch keeps native scrolling. Reduced motion shows everything in its final state with no movement and scrolls 1:1. App screens do not animate on scroll.
- **App motion (no scroll animation):** a new page fades up 8px on navigation (350ms) while the top nav stays put; the nav's ember underline, a tab's underline and the period picker's selected pill slide to the new item (400ms). A tab's content fades up 8px when it becomes active. Tổng quan: on first load the KPI cards, caption and chart cards fade up 8px, 60ms apart (400ms); when the period changes the content dims while loading, KPI figures glide from the old to the new value (600ms, never counting from 0), bar-list bars grow from the left and glide to new lengths (600ms), and charts draw in / morph to the new data (700ms). All use `--ease-board`, animate only transform/opacity (plus chart paths and digits), and are off with reduced motion.
- **Hỏi đáp motion:** the empty state's icon, title and suggested questions fade up 60ms apart; suggestion cards lift 2px on hover. A newly sent question slides in from the right (16px); "Đang phân tích…" and then the answer fade up 8px, with the follow-up chips appearing just after (250ms, 60ms apart). Turns of a reopened conversation appear without motion. "Cách tính" slides in from the right (24px, fade) while the chat column glides left, and reverses on close (400ms). The send button presses in (scale 0.9) and its arrow nudges right on hover. All `--ease-board`; off with reduced motion.
- **Đề xuất and Dữ liệu motion:** recommendation cards fade up 60ms apart (from the 6th card on, together); the chosen feedback thumb pops once; "Giả định" fades up when opened. Table rows fade in 30ms apart when they first appear (first 8 rows, then the rest together); merged-product groups fade up 60ms apart. A "processing" status chip's dot pulses. Dialogs, popovers and dropdown menus fade and scale in from 95% (200ms), dropdowns and popovers from their trigger. All `--ease-board`; off with reduced motion.
- **Đăng nhập / Đăng ký and import motion:** the form fades up with its sections 60ms apart; request and field errors fade up; the password field's eye button ("Hiện mật khẩu" / "Ẩn mật khẩu") pops its icon when toggled. On desktop the brand panel loops a "Hỏi đáp" demo: the question types itself (45ms per character), "Đang phân tích…", the answer with its two bars growing and amounts counting up, then the top recommendation slides in; it fades out and starts again. Every demo element keeps its space, so the loop never shifts the layout; reduced motion shows the finished scene. The drop zone's icon lifts 4px on hover and 6px (scale 1.1) while a file is dragged over. The selected-files card fades up. Import steps change color smoothly and a step's check scales in once. On /data/imports/[batchId] each phase (reading → column confirmation → importing → done) fades up as it arrives; staged-table cards and the questions fade up 60ms apart; an expanded table fades up; "Nhập dữ liệu xong" gets a check that scales in, then the merge notice fades up. Enter animations use a `backwards` fill, so they leave no transform behind (sticky bars stay sticky). All `--ease-board`; off with reduced motion.
- **Line illustrations (decorative, ink strokes with one ember accent, transform/opacity only, still with reduced motion):** the hanging bag (hero, Đăng nhập / Đăng ký panel, and the "Chưa có dữ liệu" empty states of Tổng quan and Dữ liệu → Bảng dữ liệu, without parallax) with ".xlsx", ".csv" and ".sql" file chips floating up and dropping into it in a loop; a receipt printing out of a counter printer in three line feeds, its total "421.295.000đ" in ember, then fading and printing again (next to "Cách hoạt động", and at the bottom right of the Đăng nhập / Đăng ký panel); Shop mẫu's monthly revenue line 09/2025–08/2026 drawing itself when it scrolls into view, the last month ("421 triệu") lit in ember with a soft pulse (under the Lợi ích title, desktop).
- **Public top bar:** stays sticky; slides up out of view while scrolling down (past its own 64px height) and slides back on any scroll up or when it holds keyboard focus (350ms, `--ease-board`; instant with reduced motion). The app top nav never hides.
- **Tagline:** "Hỏi đúng. Bán chắc." Shown under the splash lockup (uppercase label, lights up after the ember line), as the hero eyebrow, in the footer, and in the home page's browser title "Shopilot · Hỏi đúng. Bán chắc." (app pages keep "<Trang> · Shopilot").
- **Eyebrow:** ember square + "↗" + uppercase label above landing section titles.

## Components

- **Buttons:** `button-primary` for the main action per view (one per area), `button-secondary` (`surface` with `outline-strong` border) for others, `button-danger` only for destructive confirmations. Ghost text buttons for low-priority actions ("Hữu ích", "Không phù hợp").
- **KPI card:** label (`label-md`, muted) → value (`display-number`) → change line in `success`/`danger` with an up/down arrow and "so với tháng trước". Missing data state: value "Chưa có dữ liệu" in muted text plus a helper line.
- **Chart card:** card title, optional period caption, chart, tooltip showing the full formatted value.
- **Chat:** `chat-user-bubble` right-aligned; `answer-card` left-aligned containing the answer text (numbers bold), an optional chart or table, a meta line with a calendar icon ("Dữ liệu đến 15/11/2026"), a "Xem cách tính" text button, and up to 3 follow-up `chip`s. Loading: three animated dots + "Đang phân tích…". The composer is a large rounded input with a round ember send button and the helper "Shopilot chỉ trả lời từ dữ liệu bạn đã tải lên." The composer stays pinned to the bottom of the viewport (sticky within the chat column); while the conversation scrolls under it, a 1px `outline` hairline shows along its top edge.
- **Calculation panel ("Cách tính"):** sections "Khoảng thời gian", "Mốc thời gian", "Chỉ số", "Dữ liệu đã dùng" (chips), "Câu truy vấn" (`code-block`), row count + button "Xem dữ liệu gốc".
- **Recommendation card:** area chip, title, confidence badge (`badge-confidence-high` "Độ tin cậy: Cao", `-medium` "Trung bình", `-low` "Thấp"), labelled blocks "Phát hiện", "Bằng chứng" (stat pills + link "Hỏi chatbot"), "Nên làm" (bold), footer with "Tác động ước tính", expandable "Giả định", and ghost buttons "Hữu ích" / "Không phù hợp".
- **Data table:** `table-header` + `table-row`, numbers right-aligned with tabular figures, row hover `surface-muted`.
- **Status chips:** "Đã đọc" / "Hoàn tất" (success), "Đang xử lý…" (primary with progress bar), "Chờ" / "Chờ xác nhận" (muted), "Bị từ chối" / "Thất bại" (danger).
- **Confidence bar** (column detection): thin bar, green ≥ 90%, ember 60–89%, red < 60%, with the percentage.
- **Drop zone:** dashed `outline-strong` border, upload icon, turns ember-tinted on drag-over.
- **Empty states:** simple line illustration, one-line title, one-line explanation, one action.
- **Dialogs:** title, explanation, actions right-aligned; destructive dialogs require typing the workspace name before the red button enables.

## Do's and Don'ts

- **Do** make numbers the most prominent element on every data screen.
- **Do** show where every number comes from ("Xem cách tính", "Dữ liệu đến …").
- **Do** use realistic Vietnamese content from the Screens section; never lorem ipsum or English placeholders.
- **Do** keep one primary button per area and generous white space.
- **Don't** add a left sidebar or vertical navigation on any screen; navigation lives only in the top nav (and the bottom tab bar on mobile).
- **Don't** use ember as decoration; it marks the one action or figure that matters (see Colors).
- **Don't** use MoMo's pink/magenta or any MoMo logo or branding; Shopilot is an independent product.
- **Don't** use gradients, glassmorphism, neon glows, stock photos of people, or emoji in the UI. Every screen must work in both themes through tokens only.
- **Don't** use all caps outside the display roles (headlines, eyebrows, wordmark), and never truncate Vietnamese labels mid-word.
- **Don't** show technical error messages; use "Có lỗi, vui lòng thử lại".

## Screens

Sample shop "Shop mẫu" (drinks shop), data from 01/02/2025 to 14/09/2026, channels Cửa hàng (POS), GrabFood, ShopeeFood. Numbers come from `data/sample/expected.json` (`docs/sample-data.md`). Keep these numbers consistent across screens.

### 1. Trang chủ (public, no app navigation)
Top nav: logo left; "Đăng nhập" link and "Đăng ký" secondary button right. Hero in two columns: left the eyebrow "Hỏi đúng. Bán chắc." above the headline "Nhà phân tích dữ liệu riêng cho cửa hàng của bạn", subheadline "Tải file bán hàng lên, hỏi bằng tiếng Việt, nhận câu trả lời đúng từng đồng và gợi ý nên làm gì tiếp theo.", large primary button "Dùng thử ngay" with caption "Không cần đăng ký · Có sẵn dữ liệu mẫu"; right a product preview card with the user question "Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?" and the answer "Doanh thu tháng 08/2026 là 421.295.000đ, cao hơn tháng 2/2026 là 222.089.500đ (+111,5%)." with a two-bar chart and "Xem cách tính" (framed as the "Hỏi đáp" screen of "Shop mẫu"); under the button "Đọc được file từ" with chips Máy bán hàng (POS), Shopee, TikTok Shop, Excel, CSV, SQL. A full-width board band "Shop mẫu · Tháng 08/2026" shows the four KPIs from Screens 2. Benefits section titled "Hỏi về cửa hàng như hỏi một người hiểu số liệu" with three rows: "Hỏi như nói chuyện", "Số liệu kiểm chứng được", "Gợi ý chiến lược". Section "Cách hoạt động" on the full-width signal band: three cards joined by arrows — "1. Tải file Excel, CSV hoặc SQL" → "2. Xác nhận các cột quan trọng" → "3. Hỏi và nhận đề xuất" — each with a large step number and a miniature excerpt of its screen (animated once on scroll, see Shapes & Motion; final state: files "DanhSachHoaDon.xlsx" "Đã đọc" / "don-hang-online.csv" "Đang xử lý…"; columns "Mã hóa đơn" → "Mã đơn" 98% / "Tổng sau giảm giá" → "Số tiền" 88%; question "Top 5 sản phẩm bán chạy quý này?" and recommendation "Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9"). Footer: logo and the tagline "Hỏi đúng. Bán chắc.".

### 1b. Đăng nhập / Đăng ký (public)
Two columns from 1024px: left (5/12) on `surface` — the logo top left and a "← Trang chủ" link top right; the form centered at max 400px, left-aligned: title "Đăng nhập" / "Đăng ký" with a subtitle ("Chào mừng bạn quay lại với cửa hàng của mình." / "Tạo tài khoản để lưu dữ liệu và lịch sử hỏi đáp của cửa hàng."), fields "Email" and "Mật khẩu" (with an eye button to show the password), the primary submit button with a → that nudges on hover, a "hoặc" divider, "Dùng thử ngay" and the switch link ("Chưa có tài khoản? Đăng ký" / "Đã có tài khoản? Đăng nhập"); at the bottom the note "Shopilot chỉ trả lời từ dữ liệu bạn đã tải lên." Right (7/12): a viewport-high, sticky brand panel on `background` with the shutter's slat lines and a 1px `outline` left border: the line-art bag hanging at the top right, the eyebrow "Shop mẫu · Hỏi đáp" above the tagline "Hỏi đúng. Bán chắc." (headline-md), and, in a centered 560px column, the "Hỏi đáp" frame of "Shop mẫu" (a receipt prints out from under its bottom edge) looping the Screens 1 question and answer plus Screens 2's top recommendation ("Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9", "+44,4 triệu doanh thu dự kiến"). The panel is decorative (hidden from assistive tech). Under 1024px only the form shows, as a card.

### 1c. Không tìm thấy trang, lỗi, đang tải
- **404** (any unknown URL): `background` page with the logo top left; centered, fading up in turn: the line-art bag hanging empty and swaying, "404" (mono, ember, tracked), title "Không tìm thấy trang này", explanation "Đường dẫn có thể đã thay đổi hoặc trang không còn tồn tại.", primary "Về Trang chủ" and secondary "Mở Tổng quan".
- **Error** (a page fails to render): "Có lỗi, vui lòng thử lại" with an alert icon in `danger-container` that scales in and shakes once, primary "Thử lại" (re-renders the page) and secondary "Về Trang chủ". Inside the app it shows under the top nav, which keeps working; on public pages and for root failures it is a full page with the logo. Never a technical message.
- **Loading the session** (before any app page): the bag mark centered, its ember arrow drawing itself, holding and fading in a loop (1.6s); still with reduced motion.

### 2. Tổng quan (Overview)
Title "Tổng quan", caption "Dữ liệu đến 14/09/2026", segmented picker "Tháng vừa rồi" (selected) / "Quý này" / "Năm nay" / "Toàn bộ". KPI row: "Doanh thu" 421.295.000đ +17,0%; "Số đơn" 5.523 +12,8%; "Giá trị đơn trung bình" 76.280đ +3,7%; "Số lượng bán" 10.470 +12,3%; caption "Tháng 08/2026, chỉ tính đơn đã hoàn thành". Row 2: line chart "Doanh thu theo tháng" over the full data range 02/2025–09/2026 (triệu): 216, 259, 265, 272, 265, 273, 273, 271, 296, 265, 306, 295, 199, 309, 328, 334, 325, 360, 421, 194 (09/2026 is partial, 01–14/09). The chart always shows the full range; the months of the selected period are shaded (primary at 10% opacity) with filled points (one month: filled point only; "Toàn bộ": no shading); the caption stays the data range; donut "Doanh thu theo kênh" Cửa hàng 74,8%, GrabFood 14,7%, ShopeeFood 10,4%. Row 3: "Top 10 sản phẩm" bar list ("Trà sữa trân châu (L)" 58.914.000đ, "Cà phê sữa (M)" 15.745.000đ, "Trà đào cam sả (M)" 15.668.000đ, "Trà sữa trân châu (M)" 14.726.000đ, "Bạc xỉu (M)" 12.150.500đ, …) and ember card "Đề xuất nổi bật" with 3 items ("Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9" "+44,4 triệu doanh thu dự kiến"; "Tỷ trọng Cửa hàng đang giảm" "Tỷ trọng doanh thu của Cửa hàng giảm từ 90,6% (07/2026) xuống 74,8% (08/2026)."; "Dồn khuyến mãi vào ngày bán chậm" "Thứ Ba có doanh thu cao gấp 1,54 lần ngày bán chậm nhất trong tuần (06–08/2026).") and link "Xem tất cả đề xuất →".

### 3. Hỏi đáp (Q&A)
Chat with: user "Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?" → answer card with the sentence above, a two-bar chart (02/2026 199.205.500đ, 08/2026 421.295.000đ), meta "Dữ liệu đến 14/09/2026", "Xem cách tính" (active), chips "Sản phẩm nào đóng góp nhiều nhất vào phần tăng?", "So với cùng kỳ năm ngoái?", "Doanh thu theo kênh tháng 8?". Then user "Top 5 sản phẩm bán chạy quý này?" → answer "Quý 3/2026 (01/07–14/09, chưa trọn quý), 5 sản phẩm có doanh thu cao nhất:" with a table "Sản phẩm / Doanh thu / Số lượng" ("Trà sữa trân châu (L)" 91.185.000đ 1.732; "Cà phê sữa (M)" 39.919.000đ 1.377; "Trà sữa trân châu (M)" 37.889.000đ 862; "Trà đào cam sả (M)" 37.521.000đ 963; "Bạc xỉu (M)" 30.454.000đ 910). Then the loading state. Open "Cách tính" panel: "tháng vừa rồi = 01/08/2026 – 31/08/2026", "tháng 2 = 01/02/2026 – 28/02/2026", mốc "14/09/2026 (ngày có dữ liệu mới nhất)", chỉ số "Doanh thu — tổng tiền các đơn đã hoàn thành", chips "Cửa hàng - DanhSachHoaDon", "Giao hàng online - don-hang-online", quy tắc "Khoản 15.000đ ngoài tiền món: Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu", a short SQL SELECT, "8.566 dòng dữ liệu tham gia tính toán", button "Xem dữ liệu gốc". Empty state: "Bạn muốn biết gì về cửa hàng?" with 4 suggestion cards ("Tổng doanh thu tháng vừa rồi là bao nhiêu?", "Doanh thu tháng 2 là bao nhiêu?", "Top 5 sản phẩm bán chạy quý này?", "Ngày nào trong tuần bán được nhiều nhất?"). Not-found state: "Không tìm thấy thông tin này trong dữ liệu." + "Dữ liệu hiện có:" list.

### 4. Đề xuất (Recommendations)
Title "Đề xuất", subtitle "Dựa trên dữ liệu đến 14/09/2026", tabs "Hôm nay" / "Tháng này" (selected) / "Năm nay". Cards: (1) "Nhập hàng", Cao — "Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9"; Phát hiện "Tháng 8/2026, Trà sữa trân châu (L) bán gấp 4,1 lần tháng 7 và chiếm 14,0% doanh thu."; Bằng chứng "07/2026: 14.472.000đ", "08/2026: 58.914.000đ"; Nên làm "Tăng lượng Trà sữa trân châu (L) chuẩn bị mỗi ngày trong tháng 9/2026."; Tác động ước tính "+44.442.000đ doanh thu"; Giả định "Nhu cầu tháng 9/2026 giữ mức tháng 8/2026.". (2) "Kênh", Cao — "Tỷ trọng Cửa hàng đang giảm"; "Tỷ trọng doanh thu của Cửa hàng giảm từ 90,6% (07/2026) xuống 74,8% (08/2026)."; Bằng chứng "Cửa hàng 07/2026: 90,6%", "Cửa hàng 08/2026: 74,8%"; Nên làm "Xem lại giá, khuyến mãi và giờ phục vụ của Cửa hàng; chuyển bớt nguyên liệu và nhân sự sang các kênh đang tăng." (3) "Khuyến mãi", Cao — "Dồn khuyến mãi vào ngày bán chậm"; "Thứ Ba có doanh thu cao gấp 1,54 lần ngày bán chậm nhất trong tuần (06–08/2026)."; Bằng chứng "Thứ Ba: 181.121.500đ", "Chủ nhật: 117.578.500đ"; Nên làm "Chạy khuyến mãi vào Chủ nhật, ngày bán chậm nhất, thay vì dàn đều cả tuần." (4) "Sản phẩm", Trung bình — "Bánh mì que pate không bán được 45 ngày"; "Bánh mì que pate không có đơn nào từ 01/08/2026 đến 14/09/2026." Further cards of the sample: 5 "Xem lại chất lượng …" cards (high returns) and "Giữ chân khách quen". A low-confidence card adds "Tín hiệu sớm, chưa đủ để kết luận". States: tab "Năm nay" unavailable "Cần ít nhất 12 tháng dữ liệu"; nothing found "Chưa phát hiện điểm cần chú ý".

### 5. Tải dữ liệu (Upload)
Drop zone "Kéo thả file vào đây hoặc chọn file", helper "Hỗ trợ .xlsx, .xls, .csv, .sql · Tối đa 20 MB mỗi file · Tối đa 10 file mỗi lần". Table "File đã chọn" (File / Tên nguồn editable / Dung lượng / Trạng thái): "DanhSachHoaDon.xlsx" Cửa hàng 4,3 MB "Đã đọc"; "DanhSachHoaDonChiTiet_1.xlsx" Cửa hàng 4,6 MB "Đang xử lý…" 60%; "don-hang-online.csv" Giao hàng online 0,4 MB "Chờ"; "backup.sql" 6,0 MB "Bị từ chối" — "File SQL chỉ được chứa CREATE TABLE và INSERT". Button "Bắt đầu nhập". Completed state: "Nhập dữ liệu xong", per-table summary (Bảng / Thêm mới / Ghi đè / Bỏ qua / Khoảng thời gian), "3.230 dòng trùng đã bỏ theo quy tắc dữ liệu", ember notice "Có 12 nhóm sản phẩm có thể trùng" + "Xem và xác nhận", buttons "Xem tổng quan" and "Tải thêm file".

### 6. Xác nhận cột & Ghép sản phẩm
Stepper "1. Tải file" → "2. Xác nhận cột" → "3. Hoàn tất". Text "Shopilot đã nhận dạng các cột. Kiểm tra những cột được đánh dấu trước khi nhập." Card "Cửa hàng - DanhSachHoaDon" (chip "Bảng giao dịch", "DanhSachHoaDon.xlsx · 78.847 dòng") with table Cột trong file / Giá trị mẫu / Vai trò (dropdown) / Độ tin cậy: "Mã hóa đơn" → "Mã đơn" 98%; "Thời gian" → "Thời điểm" 72% and "Thời gian tạo" → "Chọn vai trò…" 70%, both highlighted with "Có 2 cột có thể là Thời điểm — hãy chọn một"; "Mã KH" → "Khách hàng" 90%; "Tổng sau giảm giá" → "Số tiền" 88%; "Trạng thái" → "Trạng thái" 95%; "Ghi chú" → "Không có vai trò". Collapsed card "Cửa hàng - DanhSachHoaDonChiTiet" with "Dùng lại cách nhận dạng lần trước". Sticky bar "Quay lại" / "Xác nhận và nhập". Merge view "Ghép sản phẩm trùng tên": "Các tên dưới đây có vẻ là cùng một sản phẩm. Xác nhận một lần, Shopilot sẽ tính gộp ở mọi nơi." Group "Hồng trà sữa (L)" 94% with "Hồng trà sữa (L)" [Cửa hàng], "hong tra sua size L" [Giao hàng online], buttons "Đồng ý" / "Không phải cùng sản phẩm".

### 7. Dữ liệu (Manage data)
Tabs "Bảng dữ liệu" / "Lần nhập" / "Sản phẩm đã ghép". Table list (Bảng / Nguồn / Loại / Số dòng / Khoảng thời gian / Vai trò đã gán): "Cửa hàng - DanhSachHoaDon" Giao dịch 78.847; "Cửa hàng - DanhSachHoaDonChiTiet" Giao dịch 126.186; "Giao hàng online - don-hang-online" Giao dịch 4.994; "Cửa hàng - DanhSachSanPham" Tham chiếu 50; "Cửa hàng - SoQuy" Tham chiếu 78.673. Row click opens a drawer "Xem 50 dòng đầu". "Lần nhập" tab: batches with status chips and a red "Xóa". Red-bordered card "Vùng nguy hiểm": "Xóa toàn bộ dữ liệu, file gốc và lịch sử hỏi đáp của workspace này. Không thể hoàn tác." + "Xóa workspace"; dialog "Xóa workspace?" — "Nhập tên workspace "Shop mẫu" để xác nhận." with "Hủy" and "Xóa vĩnh viễn" (disabled until the name matches).
