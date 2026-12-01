# SHP-003: Sample dataset and ground truth

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F02 (also used by F13, demo video) |
| Area | ai-services, data |
| Owner | B |
| Depends on | — |
| Branch | feat/SHP-003-sample-dataset |

## Goal
The "Shop mẫu" sample workspace is built from a synthetic POS export of a drinks shop plus a small generated online-orders file. Its ground truth is computed straight from the files, so the evaluation set (SHP-019) and the demo have exact expected numbers.

## Scope
**In:**
- **POS files (given, synthetic, not committed):** the 10 `.xlsx` files listed in `data/sample/README.md`. They cover 01/02/2025–14/09/2026. Quirks the import pipeline must handle:

| File | Quirks |
|---|---|
| `DanhSachHoaDon.xlsx` (order table, 78,847 rows) | Title row "DANH SÁCH HÓA ĐƠN" + blank row before the header; "Thời gian" mixes `dd/mm/yyyy` text and Excel serial numbers; money as text with comma thousands ("90,000"); status values "xong" / "Hoàn thành" / "hủy đơn" / "Đã hủy" / "trả lại" / "Hoàn trả" / "Đang giao dịch"; "Tổng sau giảm giá" includes a 15,000đ fee on ~10% of orders; no channel column |
| `DanhSachHoaDonChiTiet_1.xlsx`, `_2.xlsx` (line table, 129,416 rows) | Same title-row layout; same column set in both files (appended to one table); 3,230 fully duplicated lines; no date or status (taken from the order) |
| `DanhSachSanPham`, `DanhSachKhachHang`, `DanhSachDonViTinh` | Reference tables |
| `BaoCaoTonKho`, `DanhSachNhapHang`, `DanhSachChiTietNhapHang`, `SoQuy` | Non-sales tables (stock, purchases, cash book): must stay reference tables (`specs/domains.md` §4) |

- **`ai-services/scripts/build_sample.py`** (fixed seed, byte-identical output) writes `data/sample/don-hang-online.csv` (UTF-8, comma). It is a flat sales table for a second channel, 15/03/2026–14/09/2026, ~3,000 orders. Columns: "Mã đơn", "Ngày giờ" (`yyyy-mm-dd HH:MM:SS`), "Kênh" ("GrabFood", "ShopeeFood"), "Món", "Số lượng", "Thành tiền", "Trạng thái" ("Completed", "Cancelled"). Prices come from `DanhSachSanPham`. At least 4 products have names written differently from the POS (for example "Hồng trà sữa (L)" → "hong tra sua size L"). The script plants the signals the POS data lacks, so the workspace triggers ≥ 5 signal types.
- **`ai-services/scripts/build_expected.py`** reads the files directly with pandas, **not** through the import pipeline. It applies `specs/domains.md` §4 and §6 independently: dedup of duplicated lines, status mapping, order totals once per order, line amounts for products. It writes `data/sample/expected.json` with:
  - revenue, order count, AOV, units sold and gross profit per month × channel;
  - revenue and units per product per month (line level), with POS and online names grouped by the intended product group;
  - KPIs for the last full month (08/2026) and for 09/2026 (partial, up to 14/09);
  - the signals from §9 that fire, with the numbers that prove them.
- **`data/sample/manifest.json`** (committed): the source name per file ("Cửa hàng" for the POS files, "Giao hàng online" for the online file) and the pre-answered workspace rules (`specs/domains.md` §4.1): the 15.000đ gap is `exclude` (delivery fee, not revenue), duplicated lines are `drop`, and `SoQuy`, `DanhSachNhapHang`, `DanhSachChiTietNhapHang`, `BaoCaoTonKho` are `not_sales`. SHP-011 uses it when it builds the sample workspace.
- `.gitignore`: data files under `data/sample/` are not committed (repo size). Only `README.md` and `manifest.json` are. `data/sample/README.md` says where to get the POS files.
- `docs/sample-data.md`: files, columns, quirks, signals, how to regenerate the online file and `expected.json`.

**Out:** importing the files and building the sample workspace (SHP-007, SHP-011); copying the files to the server (SHP-002/011); the eval questions (SHP-019); stock, purchase and cash-book questions (no metrics for them in the MVP).

## References
- `specs/domains.md` §2–7, §9 · `specs/features.md` F02, F13 · ADR-0005 · ADR-0006 · `DESIGN.md` → Screens (sample numbers)

## Acceptance criteria
- [x] Running `build_sample.py` twice produces byte-identical `don-hang-online.csv`; `build_expected.py` twice produces byte-identical `expected.json`.
- [x] `expected.json` revenue for a month equals, over completed POS orders in that month, "Tổng sau giảm giá" minus 15.000đ for the orders whose gap is exactly 15.000đ (manifest rule `exclude`), plus the completed online "Thành tiền"; the test re-derives it.
- [x] Duplicated lines are counted once: for every POS order, the deduplicated line total equals "Tổng tiền hàng".
- [x] ≥ 5 signal types from `specs/domains.md` §9 fire, each listed in `expected.json` with its proving numbers.
- [x] ≥ 4 products have different names in the two sources, listed in `expected.json` under their group.
- [x] `DESIGN.md` → Screens sample numbers (shop type, "Dữ liệu đến …", KPIs, channels) are updated to the generated values in the same PR, after review by the frontend owner.
- [x] No data file other than `README.md` and `manifest.json` under `data/sample/` is tracked by git.

## Test plan
- Unit: `tests/sample_data/test_build_expected.py` on a small fixture (2 orders, one with a duplicated line, one with a fee, one cancelled) checks each §6 rule; `tests/sample_data/test_build_sample.py` checks determinism and the planted name variants.
- Manual: open `don-hang-online.csv` in Excel/LibreOffice; check Vietnamese text and dates display correctly.

## Log
- 2026-11-29: created; owner B (AI & Frontend).
- 2026-11-30: switched from three generated marketplace files to the POS export (direction B). Specs updated: `specs/domains.md` §2, §4, §6 and `specs/features.md` F02; ADR-0006 proposed. Data files stay out of git.
- 2026-11-30: scripts, tests and `docs/sample-data.md` done. 5 signal types fire (rising product, channel shift, slow mover, strong weekday, high returns). Open: `DESIGN.md` → Screens numbers (drinks shop, data to 14/09/2026, 08/2026 revenue 421.295.000đ) need the frontend owner (gross profit rule added to `specs/domains.md` §6 on 2026-11-30).
- 2026-11-30: `DESIGN.md` → Screens rewritten with the drinks-shop numbers from `expected.json` (08/2026 = "tháng vừa rồi", data to 14/09/2026). MSW mocks and the landing page still show the old fashion-shop numbers; follow-up task to switch them.
- 2026-11-30: merged (PRs #16, #19); done.
