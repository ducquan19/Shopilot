# SHP-003: Sample dataset and generator

| Field | Value |
|---|---|
| Status | todo |
| Priority | P0 |
| Feature | F02 (also used by F13, demo video) |
| Area | ai-services, data |
| Owner | B |
| Depends on | — |
| Branch | feat/SHP-003-sample-dataset |

## Goal
A deterministic, synthetic "Shop mẫu" dataset (fashion shop, three sales channels) that looks like real exported files, reproduces the numbers shown in `DESIGN.md`, and triggers at least 5 recommendation signals, plus a ground-truth file for the evaluation set.

## Scope
**In:**
- `ai-services/scripts/build_sample.py` (fixed random seed) writing to `data/sample/`:

| File | Source / channel | Format and quirks (must be present) |
|---|---|---|
| `shopee-don-hang.xlsx`, sheet `Orders` | Shopee | Columns "Mã đơn hàng", "Ngày đặt hàng" (`dd/mm/yyyy HH:MM`), "Trạng thái đơn hàng" ("Hoàn thành", "Đã hủy", "Trả hàng/Hoàn tiền"), "Tên sản phẩm", "Phân loại hàng", "Số lượng", "Giá gốc", "Tổng giá trị đơn hàng (VND)" (order total repeated on every line of the order), "Tổng số tiền người mua thanh toán", "Ghi chú" |
| `tiktok-orders.csv` (UTF-8, comma) | TikTok Shop | "Order ID", "Created Time" (`yyyy-mm-dd HH:MM:SS`), "Order Status" ("Completed", "Cancelled", "Returned"), "Product Name", "SKU ID", "Quantity", "SKU Unit Original Price", "SKU Subtotal After Discount" (line amount), "Buyer Username" |
| `so-ban-hang-facebook.xlsx`, sheet `Sổ bán hàng` | Facebook | "Ngày" (`dd/mm/yyyy`), "Khách", "SĐT", "Món" (short lowercase names), "SL", "Thành tiền" (mixed text: "289k", "1tr2", "289.000đ"); no order ID, no status |
| `danh-muc-san-pham.xlsx` | — (reference) | "Mã hàng", "Tên SP", "Danh mục", "Giá nhập" |

- Period: Shopee and Facebook 01/11/2025–15/11/2026, TikTok 02/01/2026–15/11/2026. ~3,500 orders in total, ~86 products.
- **Revenue rule for the ground truth:** completed orders only; Shopee uses "Tổng giá trị đơn hàng (VND)" counted once per order; TikTok sums line amounts; Facebook rows are all completed.
- Monthly revenue, all channels (million VND, 11/2025 → 10/2026): 120, 118, 175, 141.25, 130, 135, 128, 140, 152, 160, 162, **182.45**.
- Planted patterns:
  - Jackets ("Áo khoác dù…") in 12/2025: 58.300.000đ vs. 24.100.000đ monthly average (seasonal peak).
  - "Quần jean ống suông": 22.100.000đ in 08/2026, then −28% and −31% (declining two months).
  - ~38% of October orders below half of the AOV (small orders).
  - TikTok share rising in the last two months (channel shift).
  - One product with a return rate ≥ 2× average and ≥ 20 orders (high returns).
  - One product sold before but not in the last 30 days (slow mover).
  - At least 4 products whose names differ across the three sources (e.g. "Áo khoác dù nam chống nước - Đen - XL" / "AO KHOAC DU NAM DEN size XL" / "áo dù đen XL").
- `data/sample/expected.json`, computed by the generator from its own records (not via the import pipeline): revenue, order count and units per month × channel; revenue per product group per month; the 10/2026 KPIs; the list of planted signals.
- `docs/sample-data.md`: files, columns, quirks, planted patterns, how to regenerate.

**Out:** importing the files and building the sample workspace (SHP-007, SHP-011); the eval questions (SHP-019).

## References
- `specs/domains.md` §3–7, §9 · `specs/features.md` F02, F13 · `DESIGN.md` → Screens (sample numbers)

## Acceptance criteria
- [ ] Running the script twice produces byte-identical outputs.
- [ ] `expected.json`: 10/2026 revenue = 182.450.000, 02/2026 revenue = 141.250.000 exactly; other months within ±0.5 million of the list above.
- [ ] 10/2026 channel shares are 52% / 31% / 17% (±1 point); order count and AOV within ±2% of `DESIGN.md` (1.186 orders, 153.800đ). If not exact, `DESIGN.md` → Screens is updated to the generated values in the same PR.
- [ ] Every quirk in the table above is present; each planted pattern is listed in `expected.json` with the numbers that prove it.
- [ ] Files contain no real personal data (names and phone numbers are synthetic).

## Test plan
- Unit: generator tests assert the targets above from `expected.json` and re-derive them from the written files with pandas.
- Manual: open each file in Excel/LibreOffice; check Vietnamese text and dates display correctly.

## Log
- 2026-11-29: created; owner B (AI & Frontend).
