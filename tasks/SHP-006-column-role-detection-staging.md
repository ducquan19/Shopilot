# SHP-006: Column role detection and staging

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F04 (`specs/features.md`) |
| Area | ai-services |
| Owner | A |
| Depends on | SHP-005 |
| Branch | feat/SHP-006-column-role-detection-staging |

## Goal
Turn each `RawTable` from SHP-005 into the column and table metadata required by the import confirmation flow. Detect semantic roles, confidence and alternatives, and prepare warnings and mapping metadata for SHP-007 to stage and expose through the API.

## Scope
**In:**
- `importing/roles.py`: role detection for the roles in `specs/domains.md` §3, using deterministic name/value rules first and the fast LLM fallback described in `docs/architecture.md` §6 when rules do not confidently resolve a column.
- Use only column names and at most five sample values per column as LLM input. Route calls through `llm/client.py`; keep the versioned role-detection prompt in `ai-services/prompts/` and use structured output. Do not send whole tables or call OpenAI directly.
- Build metadata matching `StagedTable` and `StagedColumn` in `contracts/openapi.yaml`: original names, contract `DataType`, at most five sample values, detected role, confidence in `[0, 1]`, candidate roles, table kind, confirmation requirement, warnings, and mapping metadata.
- Map SHP-005 inferred types to the contract `DataType` enum without changing the normalized values or redoing SHP-005 normalization.
- Detect duplicate role candidates and ambiguous columns. A role must be assigned to at most one column per table; unresolved alternatives must be represented in `candidateFor` for the confirmation UI.
- Produce Vietnamese warnings for transaction tables missing `event_time` or a revenue-capable money role, listing the affected metrics per `specs/domains.md` §6. The table remains importable.
- Provide reusable mapping fingerprint/matching helpers for SHP-007 to reuse a confirmed mapping for the same column set, and identify a matching existing table when its column set is identical. The caller supplies existing mappings/tables; this task does not persist them.

**Out:** HTTP endpoints, events, durable staging/storage, committing rows to a workspace, deduplication, column-confirmation UI, product grouping, or changes to role definitions/business rules. These belong to SHP-007 and the listed follow-up tasks.

## Decisions
- **Confidence threshold: `0.90`.** Require confirmation when any column has confidence `< 0.90`; exactly `0.90` does not trigger confirmation by itself. Apply this whether `detectedRole` is set or null, as F04 and the contract do not exempt no-role columns. Role collisions/ambiguous candidates require confirmation regardless of score. The 90% UI band motivates the cutoff; confidence remains a detector score, not a business metric.
- **Initial table kind follows `specs/domains.md` §§2 and 4; it is provisional until confirmation and rule application.** Set `transaction` for a table meeting the defined sales signature (an `event_time` plus `amount` or `quantity` + `unit_price`), or a line table whose `record_id` overlap with an order table is at least 95%. Otherwise set `reference`. When the specified non-sales `table_purpose` trigger applies, stage as `reference` pending its answer. A `sales` answer classifies it as `transaction`; `not_sales` keeps it `reference`. Recompute kind after role changes and apply `table_purpose` at the semantic/view stage, consistent with ADR-0007. SHP-007/SHP-033 must supply relationship and rule context to the relevant stage; do not apply a weaker heuristic. ADR-0006's statement that non-sales tables become sales when the user assigns sales roles is consistent only when read alongside ADR-0007's explicit purpose question and `specs/domains.md` rule; where the question triggers, its answer controls.

## References
- Specs: `specs/domains.md` §3–4, §6; `specs/features.md` F04
- Contracts: `StagedTable`, `StagedColumn`, `SemanticRole`, `DataType`, and `TableKind` in `contracts/openapi.yaml`; SHP-007 owns the import endpoints and confirmation operation.
- Architecture: `docs/architecture.md` §5–6 (role-detection LLM fallback and data limits)
- ADRs: ADR-0002 (accepted; stack and shared LLM client); ADR-0003 and ADR-0004 are proposed and provide folder/test guidance only.

## Acceptance criteria
- [x] Every detected role is one of the `SemanticRole` values in the contract and `specs/domains.md` §3; each role is assigned to at most one column per table.
- [x] Rule-based detection runs before LLM fallback. Fallback receives only column names and at most five sample values per column, uses the shared LLM client and a versioned prompt, and returns schema-validated role/confidence data.
- [x] LLM failures, invalid structured output, and low-confidence results degrade safely to an unresolved/no-role column; they do not block staging or expose technical errors to users.
- [x] Each staged column conforms to `StagedColumn`; sample values are capped at five and `DataType` matches the contract enum.
- [x] Ambiguous columns and multiple candidates for one role are surfaced in `candidateFor`; `requiresConfirmation` is true when the agreed server threshold or role-collision rules require user input.
- [x] A transaction table missing `event_time` or a revenue-capable role gets Vietnamese warnings listing the metrics that cannot be computed; it remains eligible for import.
- [x] A confirmed mapping is reused only for the same column set; reused mappings set `mappingReused = true`. Matching existing tables set `appendToTableId` when the column set matches, without persistence or workspace writes in this task.
- [x] Tests cover every role from domains §3, ambiguous and duplicate candidates, mapping reuse/mismatch, data-type mapping, warning generation and LLM fallback/failure behavior. LLM calls are mocked outside the evaluation runner.
- [x] No API contract, endpoint, event, workspace schema or unrelated feature is changed.

## Test plan
- Unit: table-driven role-name/value mapping with IDs referencing domains §3; confidence, ambiguity, duplicate-role, table kind, warnings, fingerprint and type-mapping cases.
- Unit: mocked structured LLM responses for valid fallback, invalid output, timeout/failure and no-role fallback; assert the request contains no more than five samples per column and no row data beyond those samples.
- Integration: exercise `RawTable` → staged metadata composition without writing to workspace storage; API integration is owned by SHP-007.
- Manual: not applicable (no UI in this task).

## Log
- 2026-11-30: created from the task template; scope follows F04, the `StagedTable` contract, and the LLM fallback in `docs/architecture.md` §6.
- 2026-11-30: settled the server confirmation threshold at 0.90 and aligned `TableKind` with the existing transaction, line-table, and `table_purpose` rules in `specs/domains.md`; no contract or business-rule change.
- 2026-11-30: implemented deterministic role detection, validated LLM fallback, contract-shaped staging metadata, metric warnings, column-set matching helpers, and focused tests. Added the OpenAI SDK/shared client dependency after explicit approval; no API, workspace persistence, or business-rule changes.
- 2026-11-30: validation passed: Ruff format check, Ruff lint, Pyright, and all 205 `ai-services` tests.
- 2026-11-30: review fixes preserve duplicate-role candidates and confirmation after LLM failure; generic date columns now require fallback evidence and do not default to `event_time`.
- 2026-12-01 (B, branch fix/SHP-006-007-pos-import): fixes found on the sample POS export: aliases "Mã đơn", "Mã KH", "Mã khách hàng", "Tên hàng", "Món"; primary columns win over secondary ones of the same role ("Tên hàng" over "Mã hàng", "Tổng sau giảm giá" over "Tổng tiền hàng", "Mã KH" over "Khách hàng"); columns that carry no role (payment method, notes, discount, stock, birthday, supplier, conversion quantity…) are decided by rules, not the LLM; two confident columns of one role are left to the user ("Thời gian" / "Thời gian tạo", DESIGN.md → Screens 6); exact "Thời gian" / "Ngày" date columns are the event time. `table_purpose` hints match file names written without spaces and money values (§4 "Non-sales tables"). One-sheet workbooks are named after the file. On the sample every sales column is detected without the LLM.
- Note: per §4 a `table_purpose` question needs a time and a money column, so `BaoCaoTonKho`, `DanhSachChiTietNhapHang` and `DanhSachNhapHang` are not asked (they stay reference tables); SHP-033's acceptance list expects them.

