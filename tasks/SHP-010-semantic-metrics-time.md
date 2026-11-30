# SHP-010: Semantic views, metrics and time resolution

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | — (F07, F09, F10 build on it) |
| Area | ai-services |
| Owner | B |
| Depends on | SHP-001, SHP-003 |
| Branch | feat/SHP-010-semantic-metrics-time |

## Goal
Every number in Q&A, Overview and Recommendations comes from one set of views (`v_orders`, `v_tx`), one metric module and one period resolver.

## Scope
**In:**
- `semantic/model.py`: `SemanticModel` of sales sets (order table + line tables, or one flat table) with column roles, `excluded_gaps` from `order_amount_gap` rules and an optional product-alias table.
- `semantic/views.py`: `build_views` generates `v_orders` / `v_tx` per ADR-0006 (`UNION ALL` over sales sets); `order_amount_is_total` (§4 order-level amounts).
- `semantic/metrics.py`: the 9 metrics of `specs/domains.md` §6 with Vietnamese labels and definitions; `metric_query` picks the view level; queries for channels without cost and orders with extra amounts.
- `qa/time.py`: `TimeExpr`, `resolve_period`, `choose_anchor`, `align_to_partial`, `range_status`, `outside_range_message` (§7).

**Out:** filling `SemanticModel` from the catalog (SHP-009) and rules (SHP-033); query plans and SQL validation (SHP-012).

## References
- Specs: `specs/domains.md` §2, §4, §6, §7 · ADRs: ADR-0005, ADR-0006

## Acceptance criteria
- [x] Table-driven tests for every row of the §7 table and each anchor rule.
- [x] Table-driven tests for each §6 metric, including the order/line split, excluded gaps, order totals counted once, cost-less sales sets, lines without an order.
- [x] On the real sample (POS + online), monthly revenue, orders, units, gross profit, customers, cancel rate, revenue by month × channel and by month × product equal `data/sample/expected.json`.
- [x] ai-services lint, typecheck and pytest pass.

## Test plan
- Unit: `tests/qa/test_time.py`, `tests/semantic/test_views_metrics.py` (DuckDB through `db/connection.py`).
- Manual: cross-check script against `expected.json` (see Log).

## Log
- 2026-11-30: merged (PR #18). Cross-check on the real sample matched `expected.json` for every metric listed above.
