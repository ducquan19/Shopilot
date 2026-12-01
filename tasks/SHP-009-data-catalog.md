# SHP-009: Data catalog and relationship detection (RefreshCatalog)

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F04, F07–F10 (`specs/features.md`) |
| Area | ai-services |
| Owner | B (taken over from A on 30/11) |
| Depends on | SHP-007 |
| Branch | feat/SHP-009-data-catalog |

## Goal
A committed import is queryable at once: the catalog of committed tables becomes a `SemanticModel`, relationships are stored, and `v_orders` / `v_tx` are rebuilt, so Q&A, overview and recommendations work on uploaded data.

## Scope
**In:** `catalog/semantic.py` (`load_catalog`, `detect_relationships`, `build_semantic_model`, `refresh_catalog`), `meta.relationships`, RefreshCatalog after `ImportCompleted` in `events/handlers.py`, rules from `meta.workspace_rules` attached to tables (`order_amount_gap` → `excluded_gaps`; labels for the F08 trace), tests.
**Out:** column descriptions (`DataTable.columns[].description`), `GET /tables` (SHP-020), product groups (SHP-015, `product_aliases_table` stays empty), rule endpoints (SHP-033).

## Rules (from `specs/domains.md` §2, §4, ADR-0006)
- Order table: `record_id` + `event_time`, no `product`. Line table: `record_id` + `product`, linked to the order table holding ≥ 95% of its distinct record ids. Any other transaction table with `event_time` is a flat table; without `event_time` and unlinked it is not sales.
- Reference tables (also "Không phải đơn bán hàng") are not sales. Default channel = source name.

## Acceptance criteria
- [x] Unit tests: linking at 95% (19/20) and not at 90% (18/20), flat tables and order totals repeated per line, reference tables and tables without time, `order_amount_gap` exclude/include, rule labels per table, empty catalog.
- [x] Integration test: upload orders + lines → answer the 15.000đ question → overview revenue and top products from the new views.
- [x] Sample POS files through the API (roles corrected as a user would in step 2): store revenue 08/2026 315.329.500đ, 5.523 orders, 3.230 duplicate lines dropped, 126.186 lines, all equal to `expected.json`.

## Log
- 2026-12-01: created; owner changed from A to B. Implemented.
- Found while checking the sample end to end (not in this task's scope, reported):
  1. SHP-006 role detection on the sample: `DanhSachHoaDon` is detected as a reference table ("Thời gian", "Tổng sau giảm giá" get no role), every table is named "Cửa hàng - Sheet1", `SoQuy` is detected as a transaction table, and the `table_purpose` questions are not raised.
  2. SHP-007 commit overwrites rows with the same (record id, product) **inside one batch**: 66 rows of `don-hang-online.csv` are lost, so online revenue 08/2026 is 102.181.500đ instead of 105.965.500đ.
  3. SHP-007 commit is slow on the sample: about 12 minutes for ~200.000 rows (one `INSERT` and one `max(_row_id)` query per row); upload/parse about 75–90 s.
- 2026-12-01: merged into main; done.
