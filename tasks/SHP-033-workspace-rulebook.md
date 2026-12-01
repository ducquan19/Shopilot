# SHP-033: Workspace rulebook (detectors, storage, API)

| Field | Value |
|---|---|
| Status | in_review |
| Priority | P0 |
| Feature | F04, F06, F08 (`specs/features.md`) |
| Area | ai-services |
| Owner | B for the rulebook API and view rules (taken over on 01/12); A for detection in the import pipeline |
| Depends on | SHP-006 (staging), SHP-009 (line → order links for `order_amount_gap`) |
| Branch | feat/SHP-033-workspace-rulebook |

## Goal
The import asks the user about shop-specific conventions (fees, status words, non-sales tables, duplicates, date order), stores each answer as a workspace rule, and applies it to every later import and to the semantic views.

## Scope
**In:**
- `rules/` per ADR-0007: `store.py` (`meta.workspace_rules`), `templates.py` (prompts and labels from `specs/domains.md` §4.1), `detect.py` (one detector per type), `apply.py` (write-time helpers for `unknown_status`, `duplicate_rows`, `date_order`; view-time helpers for `order_amount_gap`, `table_purpose`).
- ParseImport fills `ImportBatch.questions`; confirm validates `answers` (`MISSING_ANSWER`, `INVALID_ANSWER`), stores rules, re-runs detection after role changes.
- `GET /internal/v1/workspaces/{id}/rules`, `PATCH` and `DELETE /rules/{ruleId}`, emitting `RulesChanged`.
- `Trace.rules` filled for answers whose rows were touched by a rule.
- Backend: the `data` proxy already mirrors new paths; add the integration test for `/api/v1/rules`.

**Out:** frontend (SHP-034); retroactive re-normalization of committed rows (ADR-0007, later).

## References
- Specs: `specs/domains.md` §4, §4.1, §6 · `specs/features.md` F04, F06, F08
- Contracts: `ImportBatch.questions`, `ConfirmImportRequest.answers`, `DataQuestion`, `WorkspaceRule`, `/api/v1/rules…`; `RulesChanged` in `contracts/events.md`
- ADRs: ADR-0005, ADR-0006, ADR-0007

## Acceptance criteria
- [ ] Each row of the §4.1 table has table-driven tests: detected, not detected, covered by an existing rule.
- [ ] Sample POS files raise exactly: one `order_amount_gap` (15.000đ, 7.947 orders), one `duplicate_rows` (line table), `table_purpose` for `SoQuy`, `DanhSachNhapHang`, `DanhSachChiTietNhapHang`, `BaoCaoTonKho`; no `unknown_status` (all values are in the §4 table).
- [ ] Confirm without all answers → `400 MISSING_ANSWER`; unknown option → `400 INVALID_ANSWER`; importing the same files again asks nothing.
- [ ] `order_amount_gap = exclude` makes 2026 revenue equal `expected.json`; switching to `include` via `PATCH` changes it at once.
- [ ] Integration tests for every new endpoint; `grep -rn "workspace_rules" ai-services/src | grep -v shopilot/rules/` is empty.

## Test plan
- Unit: `tests/rules/test_detect.py`, `test_store.py`, `test_apply.py`.
- Integration: `tests/api/test_imports.py -k answer`, `tests/api/test_rules.py`; backend proxy test for `/api/v1/rules`.

## Log
- 2026-11-30: created with ADR-0007.
- 2026-12-01 (B): rulebook API and view-time rules. `rules/templates.py` (subjects, options, `appliesTo`, ids shared by the API and the F08 trace), `rules/store.py` (`WorkspaceRule` list newest first with `createdAt` from the asking batch and `updatedAt` in `meta.rule_changes`; change with option validation; delete), `api/rules.py` (`GET /rules`, `PATCH /rules/{ruleId}` → 400 `INVALID_ANSWER` / 404, `DELETE` → 204 / 404) rebuilding the views on every change (`RulesChanged`): `order_amount_gap` and `table_purpose` act at once (the catalog table kind follows `table_purpose`), the others at the next import. MSW subjects aligned with the real wording. Tests: `tests/api/test_rules.py` (list, change at once, invalid option, delete, 404, 401), `tests/rules/test_store.py` (wording per type, newest first, `table_purpose` at once).
- Still with A (import pipeline): detection fixes on the POS sample (questions for `table_purpose`), and the `grep workspace_rules` criterion (`importing/` still reads and writes `meta.workspace_rules` directly).
