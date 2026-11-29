# SHP-031: Manage data page

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F06 (and F05 undo) (`specs/features.md`) |
| Area | frontend |
| Owner | B |
| Depends on | SHP-024 (MSW until SHP-020) |
| Branch | feat/SHP-031-manage-data-page |

## Goal
The owner sees what data Shopilot holds, can inspect a table, delete an import, undo a product merge, and delete the whole workspace.

## Scope
**In:** `app/(app)/data/page.tsx` with `features/data/`: tabs "Bảng dữ liệu" (name, source, kind, row count, time range, assigned roles; click → first 50 rows), "Lần nhập" (time, files, status, "Xóa" with confirmation), "Sản phẩm đã ghép" (confirmed groups, "Bỏ ghép"); card "Vùng nguy hiểm" with "Xóa workspace" (type the workspace name, "Hủy" / "Xóa vĩnh viễn"); loading, empty and error states; MSW handlers for tables, rows, imports, product groups and workspace delete.
**Out:** the APIs (SHP-020, SHP-015).

## References
- Specs: `specs/features.md` F05, F06; `specs/user-roles.md` · Contracts: `GET /api/v1/tables`, `GET /api/v1/tables/{id}/rows`, `GET|DELETE /api/v1/imports…`, `GET|DELETE /api/v1/product-groups…`, `DELETE /api/v1/workspace` · `DESIGN.md` → Screens 7 · `docs/design/data*.html`

## Acceptance criteria
- [x] Table list with name, source, row count, time range, assigned roles; clicking a table shows its first 50 rows.
- [x] Import batch list with time and files; deleting a batch (after confirmation) refreshes every data view.
- [x] Merged groups can be viewed and undone (F05).
- [x] "Xóa workspace" requires typing the workspace name; demo users are signed out, owners get an empty workspace.
- [x] Matches `DESIGN.md` → Screens 7 at 1440px (checked in Chrome against MSW).
- [ ] Works against the real API (after SHP-020).

## Test plan
- Component: table list + rows dialog, delete batch, undo group, delete workspace (type-to-confirm, demo signed out), empty workspace.

## Log
- 2026-11-29 B: created from the template; implemented against MSW. Shared pieces moved out of features so features stay independent (ADR-0003): `useMe` → `lib/session.ts`, `formatCell` → `lib/format-cell.ts`, `RowSetTable` → `components/ui/row-set-table.tsx`, role labels → `lib/role-labels.ts`. The rows view is a wide dialog rather than a side drawer.
  - Texts not in `specs/`/`DESIGN.md`: "Chưa có lần nhập nào", "Xóa lần nhập?" + its description, "Bỏ ghép", "Bỏ ghép nhóm sản phẩm?" + description, "Chưa có sản phẩm nào được ghép".
- 2026-11-29 B: marked done. Still open, to verify later: Works against the real API (after SHP-020).
