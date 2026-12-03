# Sample data ("Shop mẫu")

The sample workspace used by "Dùng thử ngay" (F02), the evaluation set (F13) and the demo. It is a synthetic drinks shop: a POS export of the counter sales, plus a generated file of online delivery orders.

**The data files are not in git** (repo size). Only `data/sample/README.md` and `data/sample/manifest.json` are tracked. Download the archive with the 10 POS files from [Google Drive](https://drive.google.com/file/d/1yRHDQd79XuFSYQxgpnvzA0x-31b29sHn/view?usp=sharing), extract it and put the files directly in `data/sample/` (not in a subfolder), then generate the rest (below).

## Files

| File | Kind | Rows | Notes |
|---|---|---|---|
| `DanhSachHoaDon.xlsx` | Order table | 78,847 | Title row "DANH SÁCH HÓA ĐƠN" + blank row before the header. "Thời gian" mixes `dd/mm/yyyy` text and Excel serial numbers. Money is text with comma thousands ("90,000"). Status words: "xong", "Hoàn thành", "hủy đơn", "Đã hủy", "trả lại", "Hoàn trả", "Đang giao dịch". No channel column |
| `DanhSachHoaDonChiTiet_1.xlsx`, `_2.xlsx` | Line table | 100,000 + 29,416 | Same layout and column set (appended into one table). 3,230 lines are fully duplicated. No date or status: taken from the order |
| `DanhSachSanPham.xlsx` | Reference | 50 | Product list with "Giá bán", "Giá vốn", "Nhóm hàng(3 Cấp)" |
| `DanhSachKhachHang.xlsx` | Reference | 240 | Customers (synthetic names and phones) |
| `DanhSachDonViTinh.xlsx` | Reference | 2 | Unit conversion |
| `BaoCaoTonKho.xlsx`, `DanhSachNhapHang.xlsx`, `DanhSachChiTietNhapHang.xlsx`, `SoQuy.xlsx` | Non-sales | | Stock, purchases, cash book. They must stay reference tables (`table_purpose = not_sales`) |
| `don-hang-online.csv` | Flat sales table | 4,994 lines, 2,881 orders | Generated. Channels "GrabFood" and "ShopeeFood" (column "Kênh"), 15/03/2026–14/09/2026 |
| `manifest.json` | Tracked | | Source names, pre-answered workspace rules, intended product groups |
| `expected.json` | Generated | | Ground truth (below) |

Data covers **01/02/2025–14/09/2026**. September 2026 is a partial month.

## Conventions the rules encode (`specs/domains.md` §4.1)

- **15.000đ gap.** On 7,947 orders, "Tổng sau giảm giá" is exactly 15,000đ above the sum of its lines. Every COD order has it, and no completed cash order does. It is a delivery fee. The pre-answered rule is `order_amount_gap = exclude`, so it is not revenue. 7,943 orders are adjusted: 4 have a fee plus an order-level discount, so their gap is not exactly 15,000đ and they are left as they are.
- **Duplicated lines.** `duplicate_rows = drop`. After dropping them, the line total of every order equals "Tổng tiền hàng".
- **Non-sales tables.** `SoQuy`, `DanhSachNhapHang`, `DanhSachChiTietNhapHang` and `BaoCaoTonKho` are `not_sales`.
- **Name variants.** Six products have names written differently inside the POS lines (for example "Hồng Trà Sữa (m)", "Hong tra sua (M)", "Trà  đào cam sả (L)"). Six more are written without diacritics online (for example "hong tra sua size L"). `manifest.json → productGroups` lists the intended groups (F05).

## Planted patterns (`expected.json → signals`)

| Signal | Evidence |
|---|---|
| Rising product | "Trà sữa trân châu (L)": 14.472.000đ (07/2026) → 58.914.000đ (08/2026), 14,0% of revenue |
| Channel shift | "Cửa hàng" share 90,6% (07/2026) → 74,9% (08/2026) |
| Slow mover | "Bánh mì que pate", online only, last sold 31/07/2026 |
| Strong weekday | Best weekday revenue 1,54× the worst (06–08/2026) |
| High returns | Several products ≥ 2× the average return rate with ≥ 20 orders (06–08/2026) |

Not firing: few-product dependence (top 3 = 15,9%), many small orders (18,4%).

## Key numbers (08/2026, last full month)

Revenue **421.295.000đ** (Cửa hàng 315.329.500đ, GrabFood 62.019.500đ, ShopeeFood 43.946.000đ), 5.523 orders, AOV 76.280đ, cancellation rate 2,26%, return rate 0,40%.

`grossProfit` in `expected.json` counts only lines that have a cost. Online lines have no "Giá vốn", so gross profit covers the POS only (223.063.957đ in 08/2026). This follows `specs/domains.md` §6: answers add "chưa gồm GrabFood, ShopeeFood (thiếu giá vốn)".

## Sample conversations

`manifest.json → sampleConversations` lists the conversations a "Dùng thử ngay" workspace starts with (F02): revenue and channels in 08/2026, the top earners and the rising "Trà sữa trân châu (L)", orders and cancellations, the year 2025, and gross profit with a question the data cannot answer. They use fixed periods, because the answers are stored at build time with `now` = 14/09/2026 20:00 (the end of the data, as in the evaluation set). `scripts/build_sample_workspace.py` asks them through the real Q&A pipeline. To change them, edit the list and rebuild the sample (`docs/runbook.md`).

## Regenerate

```bash
cd ai-services
uv run python scripts/build_sample.py     # don-hang-online.csv + manifest productGroups
uv run python scripts/build_expected.py   # expected.json, straight from the files
```

Both scripts are deterministic: running them twice gives byte-identical files. `build_expected.py` does not use the import pipeline. It re-implements `specs/domains.md` §4, §4.1 and §6 so the pipeline can be checked against it. Tests: `uv run pytest tests/sample_data`.
