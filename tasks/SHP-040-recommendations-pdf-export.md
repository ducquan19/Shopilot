# SHP-040: Export recommendations as PDF

| Field | Value |
|---|---|
| Status | done |
| Priority | P1 |
| Feature | F14 (`specs/features.md`) |
| Area | frontend, specs |
| Owner | Tran Duc Quan |
| Depends on | SHP-037 |
| Branch | main |

## Goal
A shop owner can save the strategy recommendations of every horizon as one PDF report to keep or share.

## Scope
**In:** "Xuất PDF" button on "Đề xuất", a print-only report of all three horizons, print CSS (A4, light theme, no nav), F14 in specs.
**Out:** PNG export, server-side PDF rendering, exporting the overview or chat answers, a new API endpoint or dependency.

## References
- Specs: `specs/features.md` F10, F14; `specs/domains.md` §9
- Contracts: `GET /api/v1/recommendations` (unchanged)

## Acceptance criteria
- [x] "Xuất PDF" is disabled until the day, month and year lists have loaded, then opens the print dialog.
- [x] The report opens with a cover (workspace, data date, export date) and a summary table of every recommendation; each horizon then starts on a new page with every recommendation component, assumptions included; empty and unavailable horizons print their reason.
- [x] A4 pages with a "Trang x / y" footer; no heading is left alone at the bottom of a page.
- [x] While printing the page uses the light theme and the file name "Bao-cao-de-xuat-dd-mm-yyyy"; both are restored after the dialog closes.
- [x] Top nav, demo banner and the on-screen page are hidden on paper.
- [x] Component tests cover the above; `pnpm lint && pnpm typecheck` and the frontend tests pass.
- [x] Checked by printing to PDF in Chrome (layout, page breaks, colors), from both the light and dark themes.

## Log
- 2026-12-03: Implemented with the browser's print dialog (no new dependency). Frontend: 306/306 tests pass. Backend tests not run here (no local Postgres); backend is untouched. Open: a manual print check in Chrome.
- 2026-12-03: Redesigned the report after a Chrome print check (headings left at page bottoms, grey page edges, technical model details): cover with summary table, one page group per horizon, two-column items, page numbers. Frontend 306/306, backend 84/84 tests pass.
