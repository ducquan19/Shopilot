# SHP-043: Name single-sheet Excel tables after the file, not "Sheet1"

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F03 (`specs/features.md`) |
| Area | ai-services, docs |
| Owner | Tran Duc Quan |
| Depends on | SHP-005 |
| Branch | fix/SHP-043-single-sheet-table-name |

## Goal
A table imported from a one-sheet Excel file is shown as `<sourceName> - <file name>` (for example `Cửa hàng - DanhSachHoaDon`), not `<sourceName> - Sheet1`. This is the behavior `importing/readers/excel.py` already intended.

## Scope
**In:** the proposed table name built in `events/handlers.py`; one integration test; architecture doc.
**Out:** merging the two invoice-detail files into one table, renaming tables of existing workspaces, any metric or Q&A change.

## References
- Specs: `specs/domains.md` 4 (one sheet = one table)
- Contracts: `openapi.yaml` `StagedTable.name` ("Proposed table name, e.g. `<sourceName> - <sheet>`"), unchanged
- ADRs: none

## Acceptance criteria
- [x] A one-sheet `.xlsx` uploaded with source name "Shopee" is staged as `Shopee - <file name without extension>`.
- [x] Multi-sheet Excel files keep `<sourceName> - <sheet name>`; CSV and SQL tables keep their previous names.
- [x] A test fails without the fix (`test_single_sheet_excel_table_is_named_after_the_file_not_sheet1`).
- [x] ai-services ruff, pyright and pytest pass.
- [x] After deploy, `sample-workspace` is rebuilt on the server (`docs/runbook.md`), because existing sample files keep the old names.

## Log
- 2026-12-03: The deployed sample workspace showed `... - Sheet1` while the local one showed file names. `read_excel` named single-sheet tables after the file, but `handlers.py` overwrote the name with the sheet name. The handler now uses the reader's table name. Eval set not run: only a display name changed.
- 2026-12-03: The first rebuild on the server still showed `Sheet1`: `deploy.sh` does not build the `sample-workspace` image, so `run` used old code. `docs/runbook.md` now builds that image before `run` and lists which changes need a sample rebuild.
- 2026-12-03: Rebuilt the sample on the server with the new image; a new "Dùng thử ngay" session shows table names after the files (`Cửa hàng - DanhSachHoaDon`).
