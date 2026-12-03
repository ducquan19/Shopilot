# SHP-041: Restore overwritten rows when an import batch is deleted; auto-refresh "Lần nhập"

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F06 (`specs/features.md`) |
| Area | ai-services, frontend, specs, adr, docs |
| Owner | Tran Duc Quan |
| Depends on | SHP-037 |
| Branch | main |

## Goal
Deleting an import batch never loses data of the batches it overwrote, so the "Lần nhập" history always matches the data that remains.

## Scope
**In:** keep overwritten rows in `history.<table>`, restore them on batch delete (including overwrite chains and widened column types), dialog text, specs §4 and F06, ADR-0012, architecture doc; the "Lần nhập" tab polls while a batch is processing.
**Out:** tables without `record_id` (deduplicated by skipping, not overwriting), a quota for kept rows.

## References
- Specs: `specs/domains.md` §4; `specs/features.md` F06
- Contracts: `DELETE /api/v1/imports/{batchId}` (unchanged)
- ADRs: ADR-0007, ADR-0012

## Acceptance criteria
- [x] A (30 orders), B (20 orders, 10 overlapping A), delete B → A's 30 orders and revenue are back.
- [x] The same file uploaded twice, delete the second → the first upload's rows remain.
- [x] Chain A → B → C on the same keys: deleting B changes nothing visible; then deleting C restores A; deleting A empties the table.
- [x] Deleting an already overwritten batch never brings its rows back later.
- [x] Restore works after a column widened from number to text.
- [x] The delete dialog says the overwritten rows will be restored.
- [x] "Lần nhập" refreshes every 2 s while a batch is processing or committing; when it finishes, tables and the other data views load again.
- [x] ai-services ruff, pyright, pytest; `pnpm lint && pnpm typecheck && pnpm test` pass.

## Log
- 2026-12-03: Found by a probe: deleting a batch lost the rows it had overwritten (A+B overlap → revenue 200.000đ instead of 300.000đ; repeated upload → empty workspace). Implemented ADR-0012 with tests first (4 failing before the fix). Eval set not run: views, metrics and Q&A are unchanged.
- 2026-12-03: "Lần nhập" stayed on "Đang xử lý…" until a reload; the list now polls every 2 s while a batch is busy and refreshes the other data views when one finishes (test failed before the fix).
