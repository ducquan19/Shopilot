# SHP-017: Signals and recommendations engine

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F10, F09 (`specs/features.md`) |
| Area | ai-services |
| Owner | B (taken over from A on 30/11) |
| Depends on | SHP-010, SHP-016 |
| Branch | feat/SHP-017-signals-recommendations |

## Goal
`GET /internal/v1/workspaces/{workspaceId}/recommendations?horizon=day|month|year` returns the recommendations of `specs/domains.md` §9 for the workspace, and the overview shows the 3 highest-impact ones of "Tháng này".

## Scope
**In:** `recommendations/service.py` (10 signals, 3 horizons, confidence, ranking, Vietnamese template texts, no LLM), signal queries in `semantic/metrics.py`, the internal route, `topRecommendations` in the overview, tests.
**Out:** feedback "Hữu ích / Không phù hợp" (SHP-023, P1), UI (SHP-018, done).

## References
- Specs: F10, F09, `specs/domains.md` §9 · Contracts: `GET /api/v1/recommendations`, `RecommendationList`, `Recommendation` · `DESIGN.md` → Screens 4

## Interpretation of §9 (decisions taken here)
- **Day:** last 7 days vs. the 7 days before: rising product, declining product (3 windows of 7 days), channel shift, small orders.
- **Month:** last 3 full months. Rising and channel shift compare the last full month with the one before; declining needs two consecutive monthly drops; concentration, small orders, strong weekday, high returns and returning customers use the 3 months; slow movers (30 days before the latest date) and the upcoming peak season.
- **Year:** only with ≥ 12 full months. Last 3 full months vs. the same months last year (rising, declining as a single ≥ 25% drop, channel shift), upcoming peak season, concentration and returning customers over the last 12 full months.
- **Upcoming peak season:** a month starting ≤ 45 days after the latest date whose same month last year is ≥ 1,5 × the average of the last 12 full months. Impact = that month − the average.
- **Returning customers** has no threshold in §9: it is shown whenever the workspace has customers.
- **Impact:** rising product = this window − previous window (month and day); peak season as above; none otherwise.
- **Confidence "related orders":** orders containing the product / of the channel / of the window.
- Ties in impact and confidence keep a fixed order (rising, declining, peak, channel, weekday, small orders, concentration, returns, slow movers, returning customers).

## Acceptance criteria
- [x] Every §9 signal row has table-driven tests at and just below its threshold; confidence rules and ranking tested.
- [x] On the sample warehouse the month horizon matches `expected.json` signals (rising Trà sữa trân châu (L) 4,1×, 14,0%, +44.442.000đ; Thứ Ba 1,54×; Cửa hàng 90,6% → 74,8%; 5 high-return products; Bánh mì que pate 45 days) and nothing else fires.
- [x] Year tab unavailable with < 12 full months; empty and stable states have Vietnamese reasons.
- [x] Integration test for the endpoint (contract body, 400 for a missing or unknown horizon, internal token).
- [x] Overview `topRecommendations` = first 3 items of the month horizon.

## Log
- 2026-11-30: created; owner changed from A to B. Implemented. Contract: `400 ValidationError` added to `/api/v1/recommendations` (required `horizon`).
- 2026-11-30: `DESIGN.md` Screens 2 and 4, the MSW fixtures (`frontend/src/mocks/sample-recommendations.ts`, exported from this service on the sample warehouse) and the `/dev` showcase now show exactly what the service returns. Percent evidence is rounded once to one decimal so it matches the finding (74,8%, not 74,85 → 74,9%).
- 2026-11-30: merged into main; done.
