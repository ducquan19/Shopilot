# SHP-036: MSW mocks and landing page on the POS sample numbers

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F02, F07, F09, F10 (`specs/features.md`) |
| Area | frontend |
| Owner | B |
| Depends on | SHP-003, SHP-034 |
| Branch | feat/SHP-036-pos-sample-mocks |

## Goal
The demo shows the same "Shop mẫu" as `DESIGN.md` → Screens (drinks shop, POS export + online orders, data to 14/09/2026) on every screen, with numbers that match what ai-services returns for the sample data.

## Scope
**In:** `frontend/src/mocks/` (overview, chat, recommendations, data, imports, rules fixtures), the landing page (`features/auth/components/landing-page.tsx`), the `/dev` showcase, and the component tests that read those fixtures.
**Out:** real endpoints (SHP-016, SHP-017, SHP-029, SHP-020, SHP-033).

## References
- `DESIGN.md` → Screens 1–7 · `data/sample/expected.json` · Contracts: `Overview`, `Answer`, `Trace`, `Recommendation`, `DataTable`, `ImportBatch`

## Acceptance criteria
- [x] No fashion-shop names, Shopee/TikTok/Facebook tables or 15/11/2026 dates left in the mocks, landing page or showcase.
- [x] Overview numbers per period (tháng vừa rồi, quý này, năm nay, toàn bộ), chat answers (numbers, SQL, tables, rules, row counts) and the not-found "Dữ liệu hiện có" list come from ai-services (`semantic/metrics.py`, the Q&A executor with fixed plans, no LLM call) on the sample warehouse.
- [x] Last month KPIs match `DESIGN.md`: 421.295.000đ +17,0%, 5.523 +12,8%, 76.280đ +3,7%, 10.470 +12,3%; channels 74,8% / 14,7% / 10,4%.
- [x] `pnpm lint && pnpm typecheck` and the frontend tests pass.
- [x] Checked at 1440px with MSW: landing, overview, chat + "Cách tính", recommendations, data, column confirmation.

## Log
- 2026-11-30: created and implemented. Found and fixed an SHP-014 bug on the way: trace `rowCount` for a comparison counted only the last period (now 8.566 rows for 08/2026 vs 02/2026; `DESIGN.md` Screens 3 said 8.354, updated to 8.566).
- 2026-11-30: decided to follow the contract: `monthlyRevenue` keeps the full data range, so the overview line chart ends with the partial month 09/2026 (01–14/09). `DESIGN.md` Screens 2 updated to match (02/2025–09/2026).
- 2026-11-30: merged into main (PR #26); done.
