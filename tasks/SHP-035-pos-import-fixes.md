# SHP-035: Reader and normalizer fixes for POS exports

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F03 (`specs/features.md`) |
| Area | ai-services |
| Owner | A |
| Depends on | SHP-005 |
| Branch | fix/SHP-035-pos-import-fixes |

## Goal
POS exports are read correctly: title rows above the header are skipped, the new status words map correctly, and date columns that mix text dates and Excel serial numbers parse.

## Scope
**In:** header-row detection (`specs/domains.md` §4 "Header row") in the Excel and CSV readers; status table additions ("xong", "hủy đơn", "trả lại", "Hoàn trả", "Đang giao dịch"); mixed text/serial date columns; comma thousands separators covered by tests.
**Out:** asking about unknown statuses and ambiguous dates (SHP-033).

## References
- Specs: `specs/domains.md` §4 · ADR-0006

## Acceptance criteria
- [x] Table-driven tests for each new §4 row (header row, each status word, mixed date column, `90,000` and `90.000đ`), each failing before the fix.
- [x] `read_file` on `DanhSachHoaDon.xlsx` gives the 12 real columns, 78,847 rows; "Thời gian" typed `date`; "Trạng thái" typed `status`.
- [x] ai-services lint, typecheck, pytest pass.

## Test plan
- Unit: `tests/importing/test_readers.py`, `test_normalize.py` with small fixtures copying the POS layout (no real sample files in the repo).

## Log
- 2026-11-30: created after switching the sample dataset to the POS export.
- 2026-11-30: done. Header rows found by `importing/header.py` (Excel and CSV; CSV still stops at the first over-limit row). Mixed text/serial dates already parsed; locked in by a test. Real `DanhSachHoaDon.xlsx`: 12 columns, 78,847 rows, no unknown status.
- 2026-11-30: merged (PR #17).
