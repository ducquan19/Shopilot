# SHP-016: Overview service

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F09 (`specs/features.md`) |
| Area | ai-services |
| Owner | B (taken over from A on 30/11) |
| Depends on | SHP-010 |
| Branch | feat/SHP-016-overview-service |

## Goal
`GET /internal/v1/workspaces/{workspaceId}/overview?period=…` returns the business overview of the workspace, with numbers equal to the chatbot's answer for the same metric and period.

## Scope
**In:** `overview/service.py` (KPIs, previous period, monthly revenue, top 10 products, channel share), the internal route, tests.
**Out:** recommendations (SHP-017; `topRecommendations` is `[]` until it lands), backend proxy (SHP-027, done), UI (SHP-030, done).

## References
- Specs: `specs/features.md` F09, `specs/domains.md` §6 (metrics), §7 (time) · Contracts: `GET /api/v1/overview`, `Overview`, `Kpi` · ADR-0005 (metrics only from `semantic/metrics.py`, periods only from `qa/time.py::resolve_period`)

## Acceptance criteria
- [x] Periods `last_month`, `this_quarter`, `this_year`, `all` resolved by `resolve_period` against the latest data date (anchor rule 3).
- [x] KPIs revenue, order_count, aov, units_sold in this order; `previousValue` is the same-length preceding period (partial periods aligned with `align_to_partial`), null when it is not fully inside the data range or for `all`; `changePct` null when previous is 0 or null.
- [x] A KPI whose role is missing has `value: null` and a Vietnamese `unavailableReason`.
- [x] `monthlyRevenue` covers the full data range; `topProducts` ≤ 10 by revenue; `channelShare` with one-decimal `sharePct`.
- [x] A workspace without data returns the empty overview (anchor rule `today`, empty lists, null KPIs).
- [x] On the sample warehouse the numbers equal `data/sample/expected.json` and the Q&A executor for the same metric and period.
- [x] Integration test for the endpoint (internal token required, period validation).

## Log
- 2026-11-30: created; owner changed from A to B.
- 2026-11-30: implemented. `overview/service.py` (`overview`, `build_overview`, `previous_period`, `parse_period`) and `GET /internal/v1/workspaces/{workspaceId}/overview` (400 `VALIDATION_ERROR` for an unknown `period`). KPIs through `metric_query`, periods through `resolve_period` + `align_to_partial` + `range_status`, % change through the Q&A `change()`. Months without sales are 0 in `monthlyRevenue`; a freshly initialized workspace (DuckDB file, no views) gets the empty overview. On the sample warehouse every period equals `expected.json` and the SHP-036 mocks (08/2026: 421.295.000đ +17,0%, 5.523 +12,8%, 76.280đ +3,7%, 10.470 +12,3%; channels 74,8 / 14,7 / 10,4%). `topRecommendations` stays `[]` until SHP-017.
- 2026-11-30: merged into main; done.
