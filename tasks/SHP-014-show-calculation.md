# SHP-014: Show calculation (trace + panel)

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F08 (`specs/features.md`) |
| Area | ai-services, frontend |
| Owner | B |
| Depends on | SHP-012, SHP-013 |
| Branch | feat/SHP-014-show-calculation |

## Goal
"Xem cách tính" shows, for every answer with numbers, the period, anchor, metric definition, the original tables and columns used, the workspace rules applied, the SQL and the number of rows, and "Xem dữ liệu gốc" shows up to 50 source rows.

## Scope
**In:**
- `semantic/lineage.py`: `build_views` stores `meta.semantic_lineage` (view column → original table, label, column; a line row takes date and status from its order table, ADR-0006) and `meta.semantic_rules` (rules per table, with the view columns they change). `SemanticModel.table_labels`, `AppliedRule(id, subject, option_label, affects)` on order/line/flat tables.
- `qa/trace.py`: `Trace.tables` with original table names and only the columns the answer read; `Trace.rules` with the rules whose columns were read; `rowCount`. Falls back to view names when a warehouse has no lineage.
- `GET /internal/v1/workspaces/{workspaceId}/answers/{answerId}/source-rows`: ≤ 50 rows of the answer's first source view (date, order, channel, product, quantity, amount, status in Vietnamese, source table), `404 NOT_FOUND` for unknown answers.
- Frontend `CalculationPanel`: each source table with "Cột: …", and a "Quy tắc dữ liệu" section when rules applied; `calculationDetails` maps `Trace.rules`.
- `scripts/build_eval_warehouse.py`: sample rules (15.000đ fee on order totals, duplicate lines).

**Out:** filling `table_labels` and rules from the catalog and rulebook (SHP-009, SHP-033: pass them into `SemanticModel`); backend `GET /api/v1/messages/{messageId}/source-rows` (SHP-029).

## References
- Specs: `specs/features.md` F08, `specs/domains.md` §4.1, §6 · Contracts: `Trace`, `RowSet`, `/internal/v1/workspaces/{workspaceId}/answers/{answerId}/source-rows` · ADRs: ADR-0005, ADR-0006, ADR-0007 · `DESIGN.md` → Screens 3

## Acceptance criteria
- [x] The trace names the original tables and columns used: order-level revenue reads "Thời gian", "Trạng thái", "Tổng sau giảm giá"; revenue by product reads "Tên hàng", "Thành tiền" from the line table and date/status from the order table.
- [x] Only rules that changed the numbers are listed (the fee rule for order totals, not for product revenue).
- [x] Source rows: ≤ 50 rows, Vietnamese labels and statuses, 404 for unknown answers, internal token required (integration test).
- [x] Panel shows columns and rules; hides rules when none (component tests); checked at 1440px: no horizontal page scroll, text not cut.
- [x] ai-services and frontend lint, typecheck and tests pass.

## Test plan
- Unit/integration: `tests/semantic/test_lineage.py`, `tests/qa/test_service.py` (trace, source rows), `tests/api/test_answers.py`; `calculation-panel.test.tsx`, `answer-format.test.ts`.
- Manual: `/dev/components` at 1440px; real sample traces via `scripts/build_eval_warehouse.py`.

## Log
- 2026-11-30: handoff for SHP-009/SHP-033: when building `SemanticModel`, set `table_labels` from `DataTable.name` and attach each workspace rule as `AppliedRule` with `affects` (`order_amount_gap` → `("order_amount",)`; write-time rules → `()`).
- 2026-11-30: eval set not rerun: the change only adds lineage, trace and source rows; plans, prompts, metrics and answers are unchanged (last run: `eval/results/latest.json`).
- 2026-11-30: merged into main; done.
- 2026-11-30: fix (SHP-036 branch): `rowCount` of a comparison counted only the last period of a view (4.067 instead of 8.566 for 08/2026 vs 02/2026); now one count per view over all its conditions joined with OR.
