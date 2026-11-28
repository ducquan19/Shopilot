# SHP-024: Design tokens, app shell and shared components

| Field | Value |
|---|---|
| Status | todo |
| Priority | P0 |
| Feature | — (UI foundation for F01–F12) |
| Area | frontend |
| Owner | B |
| Depends on | SHP-001 |
| Branch | feat/SHP-024-design-tokens-shell-components |

## Goal
Every screen can be built by composing ready-made components that already follow `DESIGN.md`, so pages look consistent and no page invents its own styles.

## Scope
**In:**
- Tailwind v4 theme in `frontend/src/styles/globals.css` mapping **every** token in `DESIGN.md` front matter (colors, typography, rounded, spacing); Be Vietnam Pro and JetBrains Mono via `next/font`.
- `components/shell/`: `TopNav` (logo, four tabs with active underline from the current route, "Tải dữ liệu" button, workspace menu with "Đăng xuất"), `DemoBanner`, `PageHeader`; `app/(app)/layout.tsx` composing them with the centered 1280px content area.
- Components named in `DESIGN.md` → Components, on top of shadcn/ui: buttons (primary, secondary, danger, ghost), `KpiCard` (incl. missing-data state), chart cards with Tremor (`LineChartCard`, `DonutChartCard`, `BarListCard`, `BarChartCard`), `AnswerCard`, `ChatUserBubble`, `CalculationPanel`, `CodeBlock`, `RecommendationCard`, `ConfidenceBadge`, `Chip`, `StatusChip`, `ConfidenceBar`, `DataTable`, `DropZone`, `EmptyState`, `ErrorState`, `Skeleton` variants, `ConfirmDialog` (type-to-confirm variant), `Tabs`, `SegmentedControl`.
- `lib/format.ts`: `formatMoney` ("182.450.000đ"), `formatMoneyShort` ("182,5 triệu"), `formatNumber` ("1.186"), `formatPercentChange` ("+12,3%", "−2,4%"), `formatDate` ("15/11/2026"), `formatMonth` ("10/2026").
- `/dev/components` page (only when `NODE_ENV !== "production"`) showing every component in every state with `DESIGN.md` sample data.

**Out:** page content and data fetching (feature tasks), mobile/tablet layouts and the bottom tab bar (P1), dark mode.

## References
- `DESIGN.md` (all sections) · `docs/design/stitch/*.html`, `docs/design/screens/*.png` (layout reference only; do not copy markup) · ADR-0002, ADR-0003 · `AGENTS.md` → UI

## Acceptance criteria
- [ ] No hex color, pixel font size or custom shadow appears outside `globals.css` (`grep -rnE "#[0-9a-fA-F]{3,6}\b" frontend/src --include=*.tsx` returns nothing).
- [ ] `/dev/components` shows every component listed above with loading, empty and error states where they apply.
- [ ] The shell and components match `DESIGN.md` and the Stitch screenshots at 1440px; Vietnamese diacritics render correctly in all weights.
- [ ] Amber is used only by recommendation components, the highlight card and the demo banner.
- [ ] `lib/format.ts` has table-driven tests covering every format above, including negative values, zero and null.
- [ ] Interactive components are keyboard accessible (shadcn/Radix defaults kept) and text contrast meets WCAG AA.

## Test plan
- Unit: `format.ts` tables; `TopNav` active tab per route; `ConfirmDialog` button disabled until the name matches.
- Manual: review `/dev/components` at 1440px against `docs/design/screens/*.png`.

## Log
- 2026-11-29: created; owner B (AI & Frontend).
