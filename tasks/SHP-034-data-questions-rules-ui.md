# SHP-034: Data questions in F04 and the "Quy tắc dữ liệu" tab

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F04, F06, F08 (`specs/features.md`) |
| Area | frontend |
| Owner | B |
| Depends on | SHP-026, SHP-031 (MSW until SHP-033) |
| Branch | feat/SHP-034-data-questions-rules-ui |

## Goal
The user answers data questions while confirming columns, sees and edits the workspace rulebook in Manage data, and sees applied rules in "Xem cách tính".

## Scope
**In:** section "Câu hỏi về dữ liệu" in the "2. Xác nhận cột" step (prompt, affected rows, ≤ 5 example rows in a `DataTable`, radio options; "Xác nhận" disabled until all are answered; `answers` sent with confirm; a new round of questions after confirm is shown in place). Tab "Quy tắc dữ liệu" in `/data` (subject, chosen option, source file, date; change option via `PATCH`, delete with `ConfirmDialog`; note "Áp dụng ngay" or "Áp dụng cho lần nhập sau" from `appliesTo`). `Trace.rules` listed in `CalculationPanel`. MSW handlers and fixtures from the sample POS questions.
**Out:** ai-services (SHP-033).

## References
- Specs: `specs/features.md` F04, F06, F08, `specs/domains.md` §4.1 · Contracts: `DataQuestion`, `WorkspaceRule`, `/api/v1/rules…`, `Trace.rules` · `DESIGN.md` → Components (existing only; ask before adding)

## Acceptance criteria
- [x] Every F04/F06/F08 criterion about data questions and rules is met, with loading, empty ("Chưa có quy tắc nào") and error states.
- [x] Component tests: confirm disabled until answered; answers in the request body; rule change and delete.
- [x] Checked at 1440px: no horizontal scroll, no cut-off text.

## Test plan
- Unit/component: Vitest + Testing Library on the questions section and rules tab.
- Manual: MSW batch with the 6 sample questions; answer, confirm, then see them in "Quy tắc dữ liệu".

## Log
- 2026-11-30: created with ADR-0007.
- 2026-11-30: implemented. "Câu hỏi về dữ liệu" in step 2 (`imports/components/data-questions.tsx`, answers kept across rounds, sent as `answers` with confirm), "Quy tắc dữ liệu" tab (`data/components/rules-tab.tsx`, PATCH/DELETE), `Trace.rules` already shown by `CalculationPanel` (SHP-014). MSW: `mocks/rules-handlers.ts` and the POS batch `/data/imports/batch-pos` with the 6 sample questions (assigning "Ghi chú" the status role raises a second round). Checked at 1440px with MSW.
- 2026-11-30: merged into main; done.
- 2026-12-03: The rules table overflowed at 1440px and hid "Thao tác": the select grew to its longest option. File and creation date now sit under the subject (3 columns), the select fills its column (full label on hover), and "Thao tác" is pinned to the right edge so "Xóa" stays visible while the table scrolls on mobile (DESIGN.md: tables scroll horizontally under 640px). Checked at 1440px and 390px.
