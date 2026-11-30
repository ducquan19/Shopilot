# SHP-016: Overview service

| Field | Value |
|---|---|
| Status | in_progress |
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
- [ ] Periods `last_month`, `this_quarter`, `this_year`, `all` resolved by `resolve_period` against the latest data date (anchor rule 3).
- [ ] KPIs revenue, order_count, aov, units_sold in this order; `previousValue` is the same-length preceding period (partial periods aligned with `align_to_partial`), null when it is not fully inside the data range or for `all`; `changePct` null when previous is 0 or null.
- [ ] A KPI whose role is missing has `value: null` and a Vietnamese `unavailableReason`.
- [ ] `monthlyRevenue` covers the full data range; `topProducts` ≤ 10 by revenue; `channelShare` with one-decimal `sharePct`.
- [ ] A workspace without data returns the empty overview (anchor rule `today`, empty lists, null KPIs).
- [ ] On the sample warehouse the numbers equal `data/sample/expected.json` and the Q&A executor for the same metric and period.
- [ ] Integration test for the endpoint (internal token required, period validation).

## Log
- 2026-11-30: created; owner changed from A to B.
