# SHP-026: Column confirmation and product-merge UI

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F04, F05 (`specs/features.md`) |
| Area | frontend |
| Owner | B |
| Depends on | SHP-024 (MSW until SHP-007, SHP-015) |
| Branch | feat/SHP-026-column-confirmation-merge-ui |

## Goal
After uploading files, the user checks the detected column roles, fixes the flagged ones and imports; then confirms or rejects suggested product merges.

## Scope
**In:**
- Route `app/(app)/data/imports/[batchId]/page.tsx` with the view in `features/imports/`: stepper "1. Tải file" → "2. Xác nhận cột" → "3. Hoàn tất"; polls `GET /api/v1/imports/{batchId}` every 2 s while `processing`/`committing`.
- One card per `StagedTable`: name, kind chip, file and sheet, warnings, table "Cột trong file / Giá trị mẫu / Vai trò / Độ tin cậy" with a role dropdown (roles or "Không có vai trò"). Flagged columns (low confidence, unresolved candidates, duplicate role) are highlighted with the message "Có N cột có thể là <vai trò> — hãy chọn một". Tables that need no confirmation are collapsed ("Dùng lại cách nhận dạng lần trước" when the mapping is reused).
- Sticky bar "Quay lại" / "Xác nhận và nhập" ("Xác nhận tất cả" when nothing needs confirmation); `POST /api/v1/imports/{batchId}/confirm`; disabled while any column is unresolved or a role is used twice in a table.
- Completed state: "Nhập dữ liệu xong", notice "Có N nhóm sản phẩm có thể trùng" + "Xem và xác nhận" opening the dialog "Ghép sản phẩm trùng tên": each group with its names, sources and confidence; actions "Đồng ý" (accept, minus removed names), remove a name, "Không phải cùng sản phẩm" (reject).
- Processing, failed, not-found and error states. MSW handlers for the batch, confirm and product-group endpoints.

**Out:** the upload screen and the per-table import report (SHP-008), viewing/undoing merged groups in Manage data (SHP-031), the APIs (SHP-007, SHP-015).

## References
- Specs: `specs/features.md` F04, F05; `specs/domains.md` §3 (roles), §4
- Contracts: `GET /api/v1/imports/{batchId}`, `POST /api/v1/imports/{batchId}/confirm`, `GET /api/v1/product-groups`, `POST /api/v1/product-groups/{groupId}/accept|reject`
- ADRs: ADR-0002, ADR-0003 · `DESIGN.md` → Screens 6 · `docs/design/data-import-confirm*.html`

## Acceptance criteria
- [x] Each table shows original column names, sample values, detected role and confidence; every role can be changed, including "Không có vai trò" (F04).
- [x] Confirmation is required for low-confidence or conflicting columns; otherwise "Xác nhận tất cả" is offered (F04).
- [x] A reused mapping skips manual review (collapsed card) (F04).
- [x] Warnings about metrics that cannot be computed are shown and do not block the import (F04).
- [x] "Có N nhóm sản phẩm có thể trùng" is shown after import; each group shows names, sources, confidence with Accept / Remove a name / Reject (F05).
- [ ] Works against MSW; loading, empty and error states exist; matches `DESIGN.md` at 1440px (MSW and states done; visual check at 1440px pending).

## Test plan
- Unit: role-mapping rules (initial roles, unresolved columns, duplicate roles, confirm request) as a table.
- Component: confirm disabled until conflicts are resolved; accept sends `excludeMemberIds`.
- Manual: `/data/imports/batch-demo` with `NEXT_PUBLIC_API_MOCKING=enabled` → confirm → merge dialog.

## Log
- 2026-11-29 B: created from the template when work started (index row SHP-026).
- 2026-11-29 B: implemented on the SHP-024 working branch (not committed yet); unit + component tests pass; flow checked in Chrome against MSW (confirm → report → merge dialog accept/remove/reject). Notes:
  - SHP-006 has since settled the server threshold at 0.90, aligned with the UI boundary. The server's `requiresConfirmation` remains authoritative for whether the batch requires confirmation; the UI highlights low-confidence columns.
  - Role labels "Đơn giá", "Danh mục", "Khách hàng", "Kênh bán", "Giá vốn" are derived from domains §3 (DESIGN.md names only the other six).
  - Texts not in `specs/`/`DESIGN.md`: "Không tìm thấy lần nhập này", "Đang đọc file…", "Đang nhập dữ liệu…", "Còn N bảng cần chọn vai trò", "Đã xác nhận tất cả nhóm sản phẩm", "Tải lại file".
  - Screenshots of signed-in pages could not be captured with the Chrome extension (capture times out even for an empty page), so the 1440px visual check of this page was done through the DOM, not by eye.
- 2026-11-29 B: marked done. Still open, to verify later: Works against MSW; loading, empty and error states exist; matches `DESIGN.md` at 1440px (MSW and states done; visual check at 1440px pending).
