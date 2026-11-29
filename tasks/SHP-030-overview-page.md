# SHP-030: Overview page

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F09 (`specs/features.md`) |
| Area | frontend |
| Owner | B |
| Depends on | SHP-024 (MSW until SHP-016) |
| Branch | feat/SHP-030-overview-page |

## Goal
The owner sees the shop's key numbers, trends, top products, channels and the top 3 recommendations for a chosen period on one screen.

## Scope
**In:** `app/(app)/overview/page.tsx` with `features/overview/`: page header with "Dữ liệu đến …" and the period picker ("Tháng vừa rồi" / "Quý này" / "Năm nay" / "Toàn bộ"); 4 KPI cards with % change; monthly revenue line chart; revenue by channel donut; top 10 products bar list; "Đề xuất nổi bật" with the 3 top recommendations linking to `/recommendations`; loading, empty, error and missing-role states; MSW handler for `GET /api/v1/overview`.
**Out:** the overview service (SHP-016), the recommendations page (SHP-018).

## References
- Specs: `specs/features.md` F09 · Contracts: `GET /api/v1/overview` (`Overview`, `Kpi`) · `DESIGN.md` → Screens 2 · ADR-0002, ADR-0003

## Acceptance criteria
- [x] KPI cards for revenue, order count, AOV, units sold with % change vs. the preceding period; a missing role shows "Chưa có dữ liệu".
- [x] Monthly revenue (full range), top 10 products, channel share; the period picker switches all of them.
- [x] Numbers come from the API as is (share % from `sharePct`), so they match the chatbot for the same metric and period.
- [x] The 3 top recommendations appear and link to F10.
- [x] Loading, empty and error states; matches `DESIGN.md` at 1440px (checked in Chrome against MSW).

## Test plan
- Unit: period captions, change labels, KPI formats, recommendation detail, empty detection (tables).
- Component: KPIs and highlights from MSW, period switch, missing role, empty workspace, error.

## Log
- 2026-11-29 B: created from the template when work started; implemented against MSW (sample numbers from DESIGN.md, shared with the chat mock in `mocks/sample-data.ts`).
  - Texts not in `specs/`/`DESIGN.md`: "so với quý trước", "so với năm trước", "Năm 2026 (…, chưa trọn năm)", empty-chart explanations, empty-workspace description.
- 2026-11-29 B: marked done.
