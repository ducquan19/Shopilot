# SHP-008: Upload page and import report

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F03 (`specs/features.md`) |
| Area | frontend |
| Owner | B |
| Depends on | SHP-024 (MSW until SHP-007) |
| Branch | feat/SHP-008-upload-page |

## Goal
The owner drags in or picks sales files, names the source of each one, starts the import and sees per-file errors; valid files continue to column confirmation and the import report.

## Scope
**In:** `app/(app)/data/upload/page.tsx` with `features/imports/`: stepper at "1. Tải file"; drop zone with the §4 helper; table "File đã chọn" (File / Tên nguồn editable, default = file name without extension / Dung lượng / Trạng thái) with "Chờ", "Đang xử lý…" while sending, "Bị từ chối" + reason; client-side checks of format, 20 MB and 10 files (`upload-files.ts`); "Hủy" and "Bắt đầu nhập" (`POST /api/v1/imports`, multipart `files` + `sourceNames`); contract messages for `NO_FILES` / `TOO_MANY_FILES` / `WORKSPACE_ROW_LIMIT`, otherwise "Có lỗi, vui lòng thử lại"; when every file is rejected the server's reasons are shown on the upload page, otherwise the user goes to `/data/imports/{batchId}`. On the batch page, files the server rejected stay listed ("File đã tải lên", "Đã đọc" / "Đang xử lý…" / "Bị từ chối"). The per-table report (rows added, overwritten, skipped with reasons, time range) is the completed step already built in SHP-026. MSW handler for `POST /api/v1/imports`.
**Out:** reading and import APIs (SHP-005–007), column confirmation and product merge UI (SHP-026).

## References
- Specs: `specs/features.md` F03, `specs/domains.md` §4 · Contracts: `POST /api/v1/imports`, `GET /api/v1/imports/{batchId}` (`ImportBatch`, `ImportFile`, `ImportReport`) · `DESIGN.md` → Screens 5 · `docs/design/data-upload*.html` · ADR-0003

## Acceptance criteria
- [x] Drag and drop or pick files; wrong format, > 20 MB or beyond 10 files shows a per-file error and the other files are still imported (F03).
- [x] The user names each file's source (defaults to the file name) (F03).
- [x] Progress is shown ("Đang xử lý…" while sending, then the batch page polls every 2 s) (F03).
- [x] When done, the report per table shows rows added, overwritten, skipped with reasons, and the time range (F03; completed step from SHP-026).
- [x] Server-rejected files (e.g. forbidden SQL statements) show the reason; never a technical message.
- [x] Works against MSW; checked in Chrome at 1440px (no horizontal scroll).
- [ ] Works against the real API (after SHP-007); the 20 MB / < 60 s target is a backend check (SHP-005/007).

## Test plan
- Unit: file rules (formats, 20 MB, empty, 10-file limit and removal, default source name, multipart order) as tables; `formatFileSize`.
- Component: listing with per-file errors, disabled start, "Hủy", upload sends valid files with source names and opens the batch, all files rejected, `WORKSPACE_ROW_LIMIT` message, generic error; batch page keeps rejected files visible.

## Log
- 2026-11-30 B: created from the template when work started; implemented against MSW.
  - Texts not in `specs/`/`DESIGN.md`: "Chỉ hỗ trợ file .xlsx, .xls, .csv, .sql", "File lớn hơn 20 MB", "File không có dữ liệu", "Tối đa 10 file mỗi lần" (per-file), "Đang tải lên…", "File đã tải lên", "Bỏ <file>" (remove button label).
  - Upload progress is indeterminate ("Đang xử lý…" without %) because `fetch` reports no upload progress; the 60% bar in DESIGN.md would need XHR.
  - In Vitest (jsdom) multipart bodies cannot be read back by MSW in Node, so component tests check the appended `FormData` parts; the browser MSW handler reads the real body (checked in Chrome).
- 2026-11-30 B: marked done. Still open, to verify later: works against the real API (after SHP-007).
