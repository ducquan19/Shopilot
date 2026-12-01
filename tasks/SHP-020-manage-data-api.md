# SHP-020: Manage data API (tables, batches, delete workspace)

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F06 (`specs/features.md`) |
| Area | ai-services, backend |
| Owner | B (taken over from A on 01/12) |
| Depends on | SHP-007, SHP-009, SHP-015 |
| Branch | feat/SHP-020-manage-data-api |

## Goal
The "Dữ liệu" page shows real tables, first rows and import batches; deleting a batch or the whole workspace works end to end.

## Scope
**In:**
- ai-services `catalog/manage.py` + `api/data.py`: `GET /tables` (data types from the stored columns, `money` for amount/price/cost roles; date range from the table's time column, or from the linked order table for line tables; relationships from `meta.relationships`), `GET /tables/{id}/rows` (≤ 50, import order), `GET /imports` (newest first), `DELETE /imports/{batchId}` (rows of the batch removed, tables left empty dropped, catalog and views refreshed), internal `DELETE /workspaces/{id}` (whole workspace folder).
- `GET /status` and `clone-sample` ignore the `product_aliases` table (a workspace with only confirmed groups left is empty).
- backend `DELETE /api/v1/workspace`: `CONFIRM_NAME_MISMATCH`; owner → workspace recreated empty; demo → user deleted (cascade) and cookie cleared.
- Contract: `400 ValidationError` on `GET /tables/{id}/rows`.
**Out:** chat history deletion (conversations live in SHP-029); restoring rows a deleted batch had overwritten (domains §4: overwrite).

## Acceptance criteria
- [x] Integration tests (ai-services): tables with roles, types, date ranges (also for line tables), relationships; first rows, 404, 400; batches newest first; deleting a batch changes the overview and drops empty tables, 404 afterwards; deleting the workspace removes everything and is idempotent; 401 without token.
- [x] Integration tests (backend): name mismatch, owner recreated empty, demo user deleted and signed out.

## Log
- 2026-12-01: created; owner changed from A to B. Implemented.
- 2026-12-01: merged into main; done.
