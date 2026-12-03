# Domains

Terminology, domain boundaries, and business rules. When code and spec disagree, **the spec is right**. To change a rule, edit this file first.

> Vietnamese text in quotes (column names, time expressions, user-facing messages) is literal input or output, so keep it in Vietnamese. English glosses are in parentheses.

## 1. Domains

```
Workspace → Import → Storage & Catalog → Metrics & Time → { Q&A, Overview, Recommendations }
                                                         ↘ Evaluation (internal)
```

| Domain | Responsible for | Does not |
|---|---|---|
| **Workspace** | Accounts, workspaces, trial users' temporary workspaces | Multi-member permissions |
| **Import** | Reading files, detecting columns, normalizing, deduplicating | Modify the user's original data |
| **Storage & Catalog** | Storing tables in their original structure; describing tables, columns, roles, relationships; product merging | Force data into a fixed schema |
| **Metrics & Time** | One single definition for each metric and each time expression | Presentation |
| **Q&A** | Vietnamese question → verifiable answer | Make up numbers |
| **Overview** | KPIs and trends from the standard metrics | Metrics outside the catalog |
| **Recommendations** | Compute signals in code → write recommendations | Recommend without a signal |
| **Evaluation** | Question set with answers, measures accuracy | User-facing UI |

## 2. Terminology

| Term | Code | Meaning |
|---|---|---|
| Workspace | `Workspace` | All data of one business. Data never crosses workspaces |
| Import batch | `ImportBatch` | One upload, with one or more files |
| Table | `DataTable` | One Excel sheet, one CSV file, or one table in a SQL file |
| Transaction table | `transaction` table | A sales table: one with an `event_time` column and either `amount` or (`quantity` + `unit_price`), or a line table linked to an order table |
| Order table | `transaction` table | A transaction table with `record_id` and no `product`: one row per order (time, status, customer, order total) |
| Line table | `transaction` table | A table with `record_id` and `product` whose `record_id` values are found in an order table; it may have no `event_time` or `status` of its own |
| Sales set | `SalesSet` | An order table plus its line tables, or one flat table that has both order and product columns (section 6) |
| Data question | `DataQuestion` | A multiple-choice question the import asks when it finds something in the data that the shop's own conventions decide (section 4.1) |
| Workspace rule | `WorkspaceRule` | The user's answer to a data question, stored for the workspace and applied to every later import (section 4.1) |
| Reference table | `reference` table | Any other table (product list, customer list, stock, purchases from suppliers, cash book…) |
| Column role | `SemanticRole` | The standard meaning of a column, regardless of its original name (section 3) |
| Data catalog | `DataCatalog` | Description of every table, column, role, and relationship in a workspace |
| Product group | `ProductGroup` | Different product names confirmed to be the same product |
| Anchor date | `AnchorDate` | The date treated as "now" when interpreting relative time expressions |
| Period | `Period` | A resolved range `[start, end]`, inclusive at both ends |
| Signal | `Signal` | A finding computed by code from the data |
| Recommendation | `Recommendation` | A suggested action, built from signals |

## 3. Column roles

| Role | Meaning | Example column names |
|---|---|---|
| `record_id` | Order / transaction ID | Mã đơn hàng, Order ID, Số HĐ |
| `event_time` | When it happened | Ngày đặt, Ngày bán, created_at |
| `amount` | Money amount | Thành tiền, Tổng thanh toán |
| `quantity` | Quantity | SL, qty |
| `unit_price` | Unit price | Giá bán, Đơn giá |
| `product` | Product | Tên SP, SKU, Mã hàng |
| `category` | Product category | Danh mục, Loại |
| `customer` | Customer | Tên KH, SĐT, customer_id |
| `channel` | Sales channel | Sàn, Nguồn, Kênh |
| `status` | Status | Trạng thái đơn |
| `cost` | Unit cost | Giá nhập, Giá vốn |

- Each role has **at most one column** per table. If there are several candidates, the user picks one at import time (F04 in `features.md`). The chatbot never has to guess.
- Columns without a role are still stored and can still be asked about.

## 4. Import rules

Input files are lists: one header row, then one row per record. They have **no total or subtotal rows and no merged cells**; files that break this are out of scope, not bugs.

- **Formats:** `.xlsx`, `.xls`, `.csv`, `.sql`. Max 20 MB per file, 10 files per upload, 500,000 rows per workspace. For a multi-sheet Excel file, each sheet is a table; empty sheets are skipped.
- **Header row:** the header is the first row, among the first 10 non-empty rows, with at least 2 non-empty cells that are all text. Rows above it (report titles such as "DANH SÁCH HÓA ĐƠN", export dates) are skipped. If no row qualifies, the first non-empty row is the header.
- **`.sql` files:** only `CREATE TABLE` and `INSERT` are accepted. Any other statement rejects the whole file with a clear error.
- **CSV:** auto-detect encoding (UTF-8, UTF-16, Windows-1258) and delimiter (`,` `;` tab).
- **Column types:** each column is `date`, `money`, `number`, `status` or `text`. A header hint ("Ngày", "Thời gian", "Giá", "Tiền", "Trạng thái"…) decides the type only when at least half of the non-empty values parse as that type ("Số ngày giao" with values 3, 5 is a number, not a date); a status header always means `status`. Otherwise a column is `date`, `status` or `money` when ≥ 60% of its values are, `number` when all are, else `text`.
- **Empty cells:** in `date`, `money` and `number` columns, `-`, `--`, `—`, `N/A`, `#N/A`, `null` and blank cells are empty, not errors.
- **Dates:** any common shop format, with or without a time, in the `Asia/Ho_Chi_Minh` time zone. One column may mix these forms (text dates and serial numbers side by side):

| Form | Examples |
|---|---|
| Numeric, day/month first or month/day first, year last (4 or 2 digits, years 1900–2100); separators `/` `-` `.` or space | "15/11/2026", "15-11-2026", "15.11.26", "19/02/1967" |
| Year first | "2026-11-15", "2026/11/15" |
| Vietnamese month words | "1 thg 6 2025", "01 Thg 06, 2025", "1 tháng 6 2025", "ngày 1 tháng 6 năm 2025" |
| English month names | "Jun 1, 2025", "1 June 2025" |
| A leading weekday is ignored | "Thứ Hai, 02/06/2025", "T2, 02/06/2025" |
| Time before or after the date: `HH:MM[:SS]`, `AM`/`PM`, `SA`/`CH`, "14h30", "9h" | "01/06/2025 2:30 PM", "14:30 01/06/2025" |
| ISO 8601 with a time zone, converted to Vietnam time | "2025-06-01T07:30:00Z" |
| Excel serial numbers between 1970 and 2100, also as text in a date column | 45809, "45809" |

  If day/month is ambiguous (no value in the column proves the order), the import asks a `date_order` question (section 4.1).
- **Money:** strip `đ ₫ VND VNĐ đồng`, spaces and thousands separators (dots `90.000`, commas `90,000` or spaces `1 200 000`, when the groups after the separator are exactly 3 digits; otherwise the separator is the decimal mark). With both marks, the last one is the decimal mark ("1.200.000,50", "1,200,000.50"). `1tr2` = 1,200,000, `50k` = 50,000; also "triệu", "củ" (million), "nghìn", "ngàn" (thousand), "tỷ", "tỉ" (billion): "1,5 triệu" = 1,500,000. Parentheses or a minus sign mean negative: "(50.000)" = −50,000. Store as integer VND, rounded half up. VND only.
- **Numbers:** VN or EN separators as for money, decimals kept ("1,5" = 1.5); a trailing unit word is dropped ("3 cái", "2 sp", "1,5 kg"). Values with a leading zero ("0901234567", "00123") or starting with "+84" are codes or phone numbers and stay text.
- **Text:** NFC, trimmed, zero-width characters removed, no-break spaces turned into spaces, Excel `="00123"` unwrapped. Inner spacing is kept: "Cold  brew (L)" vs "Cold brew (L)" is a product merge suggestion (section 5).
- **Unreadable cells:** a non-empty cell of a `date`, `money` or `number` column that none of the rules above can read triggers an `unparsed_values` question (section 4.1). It is never dropped or kept as text silently.
- **Status:** map to `completed`, `cancelled`, `returned`, `pending`, matching regardless of case, accents, spacing and punctuation ("Da huy", "HUỶ ĐƠN" and "Trả hàng / Hoàn tiền" match):

| Status | Values (examples) |
|---|---|
| `completed` | "Hoàn thành", "Hoàn tất", "xong", "Completed", "Đã giao", "Giao hàng thành công", "Đã nhận hàng", "Đã thanh toán", "Delivered" |
| `cancelled` | "Đã hủy", "hủy", "hủy đơn", "Hủy bỏ", "Cancelled" |
| `returned` | "Trả hàng/Hoàn tiền", "trả hàng", "trả lại", "Hoàn trả", "Hoàn hàng", "Returned", "Refunded" |
| `pending` | "Chờ xử lý", "Đang xử lý", "Đang giao dịch", "Chờ lấy hàng", "Đang giao", "Đang vận chuyển", "Chưa thanh toán", "Pending" |

  A value that is neither in this table nor in a workspace rule triggers an `unknown_status` question (section 4.1). **If a sales set has no `status` column, every row is `completed`.** A line table takes the status of its order.
- **Non-sales tables:** a table with `event_time` and a money column triggers a `table_purpose` question (section 4.1) when its file, sheet or column names suggest purchases, returns, payments or stock ("nhập hàng", "NCC", "nhà cung cấp", "trả hàng", "hoàn trả", "phiếu trả", "sổ quỹ", "phiếu thu", "phiếu chi", "tồn kho"), or when its `record_id`-like column points to another transaction table's `record_id`. Until it is answered "Đơn bán hàng", it is a reference table.
- **Channel:** taken from the `channel` column; if there is none, use the source name the user gives the file at import (defaults to the file name).
- **Merging and deduplication:** a file with the same column set as an existing table is **appended to that table**. Within a table, rows of a new batch with the same `record_id` (and the same `product`, if present) as existing rows **overwrite** them. The overwritten rows are kept out of every view and metric, so that deleting the overwriting batch restores them (F06, ADR-0012). Tables without `record_id` deduplicate by full row content. Inside one batch, rows that are identical in every column trigger a `duplicate_rows` question (section 4.1).
- **Order-level amounts:** if `amount` is identical on every row of the same `record_id`, then `amount` is the whole order's total and **is counted only once per order**.
- **Table relationships:** detected automatically from column names, data types, and value overlap. Users do not declare join keys. A table with `record_id` and `product` is linked to an order table when ≥ 95% of its `record_id` values are found in that table's `record_id`; it then becomes that order table's line table. Lines without a matching order are kept but left out of metrics, and counted in the import report as "dòng không có đơn tương ứng".
- Every row can be traced back to its import batch and source file.

### 4.1 Workspace rulebook

Shops record data in their own way. When the import finds something only the shop can decide, it asks the user a **data question** in the "Xác nhận cột" step (F04), and stores the answer as a **workspace rule**. Later imports apply the rule without asking again.

- Questions are detected by code with fixed checks and worded from fixed templates. Each shows how many rows are affected and up to 5 example rows. The answer is one of a fixed set of options; there is no free text.
- **Every question must be answered before the batch is committed.** There are no silent defaults.
- A rule matches by its key (below). A rule is applied only to data that matches its key; it never changes a metric definition (section 6).
- Rules are listed in Manage data (F06), where the user can change the option or delete the rule. A deleted rule is asked again at the next import that needs it.
- Rules that act on the views (`order_amount_gap`, `table_purpose`) take effect at once. Rules that act while rows are written (`unknown_status`, `duplicate_rows`, `date_order`, `unparsed_values`) apply to later imports; to update rows already imported, the user deletes that batch and imports it again.
- The demo workspace (F02) comes with its rules already answered.
- "Xem cách tính" (F08) lists the rules that affected the numbers in an answer.

| Type | Asked when | Key | Options (stored value: label) | Effect |
|---|---|---|---|---|
| `order_amount_gap` | In a sales set with line tables, ≥ 1% of orders have the same non-zero gap = order `amount` − sum of line `amount` (asked for at most the 3 most frequent gaps) | order table's column-set fingerprint + gap value | `exclude`: "Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu" · `include`: "Thu nhập của cửa hàng (phụ thu), tính vào doanh thu" | `exclude`: the gap is subtracted from the order amount of the orders that have exactly that gap |
| `unknown_status` | A `status` value is not in the table in section 4 | normalized value (whole workspace) | `completed` · `cancelled` · `returned` · `pending` (labels "Hoàn thành", "Đã hủy", "Trả hàng", "Đang chờ") | The value maps to that status |
| `table_purpose` | See "Non-sales tables" above | table's column-set fingerprint | `sales`: "Đơn bán hàng" · `not_sales`: "Không phải đơn bán hàng (nhập hàng, trả hàng, thu chi, tồn kho…)" | `not_sales`: reference table, never in metrics |
| `duplicate_rows` | Rows identical in every column inside one batch | table's column-set fingerprint | `drop`: "Bị trùng, chỉ giữ một dòng" · `keep`: "Là các lần bán riêng, giữ tất cả" | `drop`: one row kept per identical group |
| `date_order` | A date column whose day/month order no value proves | column-set fingerprint + column name | `dmy`: "Ngày trước, tháng sau (31/01)" · `mdy`: "Tháng trước, ngày sau (01/31)" | Dates in that column are read in that order |
| `unparsed_values` | A `date`, `money` or `number` column has non-empty cells that the section 4 rules cannot read (prompt names the column, the count and "ngày", "số tiền" or "số") | column-set fingerprint + column name | `blank`: "Để trống các ô này, vẫn giữ dòng" · `drop_rows`: "Bỏ các dòng có ô này" | `blank`: those cells are stored empty and the column keeps its type · `drop_rows`: rows with such a cell are not imported and are counted in the report as "Dòng có ô không đọc được đã được bỏ qua." |

## 5. Product merging

- After each import, the system suggests groups of product names that look like the same product (from the `product` columns of all tables).
- The user confirms **once**: accept, remove names from the group, or reject the group. The choice is remembered; a known name in a later import is merged automatically.
- After confirmation, every metric, answer, and recommendation **aggregates by group**, displayed under the shortest name in the group. Unconfirmed names are separate products.

## 6. Metrics

Computed over **all sales sets** in the workspace, unless the question filters by channel or table. "Completed" means `status = completed`.

**Which amount is used (sales set with an order table and line tables):**
- Order-level metrics (`revenue` totals, `order_count`, `aov`, `cancel_rate`, `return_rate`, `customer_count`, `repeat_rate`) use the order table: its `amount` is the order total, counted once per order. Time, status, customer and channel always come from the order table.
- When a question groups or filters by `product` or `category`, `revenue` is the sum of the line tables' `amount` over completed orders. Without a line `amount`, use `quantity × unit_price`.
- `units_sold` and `gross_profit` always use the line tables.
- Order totals may include amounts that no line carries (for example a delivery fee). The workspace's `order_amount_gap` rule (section 4.1) decides whether each such amount is part of revenue. Order amounts are **never split across products**: when included gaps remain, revenue by product can add up to less than total revenue, and product-level answers add the note "Doanh thu theo sản phẩm chỉ tính tiền hàng, chưa gồm phụ thu của đơn" when the period has such orders.
- If the order table has no `amount`, revenue is the sum of the line amounts.
- When some sales sets have no `cost`, `gross_profit` covers only the others and the answer names the channels left out: "chưa gồm <kênh> (thiếu giá vốn)".

| Metric | Definition | Required roles |
|---|---|---|
| Revenue `revenue` | Sum of `amount` over completed rows. Without `amount`, use `quantity × unit_price` | amount, or quantity + unit_price |
| Order count `order_count` | Number of distinct completed `record_id`s; without `record_id`, count rows | - |
| Units sold `units_sold` | Sum of `quantity` over completed rows | quantity |
| Average order value `aov` | `revenue / order_count` | same as revenue |
| Cancellation rate `cancel_rate` | cancelled orders / all orders | status |
| Return rate `return_rate` | returned orders / (completed + returned) | status |
| Customer count `customer_count` | Number of distinct `customer`s with completed orders | customer |
| Repeat rate `repeat_rate` | Customers with ≥ 2 orders in the period / customer count | customer |
| Gross profit `gross_profit` | `Σ line amount − Σ(quantity × cost)` over completed lines **that have a cost**; sales sets without a `cost` column are left out | quantity, cost |

- "Doanh thu", "doanh số", "tiền bán được", "kiếm được" (all mean revenue / money earned) map to `revenue`.
- "Bán chạy", "bán nhiều nhất" (best-selling) ranks products by `revenue`, highest first, and also shows `units_sold`.
- If a required role is missing, answer "chưa có dữ liệu …" (no data yet for …) and suggest which kind of file to upload.
- Difference = A − B; % change = (A − B) / |B|. If B = 0, do not compute %.
- Display: money as `182.450.000đ` (or `182,5 triệu` in summaries), percentages rounded to 1 decimal place, comma as decimal separator.

## 7. Time

**Anchor date, chosen per question:**
1. Question contains "hôm nay", "hôm qua", "tính đến nay" (today, yesterday, up to now) → the current date (Vietnam time).
2. Question names a specific date → that date.
3. Otherwise → the latest date with data in the queried tables.

Every answer states the anchor used. If rule 1 applies but data only goes up to an earlier date, say so.

| Expression | Period (example anchor 15/11/2026) |
|---|---|
| tháng này (this month) | 01–15/11/2026, noted as "chưa trọn tháng" (partial month) |
| tháng vừa rồi, tháng trước (last month) | 01–31/10/2026 |
| tháng 2 (February, no year) | most recent February not after the anchor: 02/2026 |
| tuần này / tuần trước (this / last week) | weeks start on Monday |
| quý này / quý trước (this / last quarter) | Q4/2026 (partial) / Q3/2026 |
| năm nay / năm ngoái (this / last year) | 01/01–15/11/2026 / all of 2025 |
| N ngày qua (past N days) | N days including the anchor date |
| dịp Tết (Tết season) | 14 days before to 7 days after the 1st day of Lunar New Year |
| dịp 11.11, 12.12 (11.11, 12.12 sales) | that date ± 2 days |

- When comparing a partial period with a full one (e.g. this month vs. last month), compare the same number of days from the start of each period and say so.
- If the period is outside the data range, say "dữ liệu chỉ có từ … đến …" (data only covers … to …). **Do not answer 0.** If the period is within range but has no orders, answer 0.

## 8. Q&A

- The chatbot finds the tables, columns, and relationships it needs from the data catalog. If it cannot, it answers **"Không tìm thấy thông tin này trong dữ liệu"** (this information was not found in the data) and lists the data available.
- Every number in an answer must come from the query result. If the check fails, retry once; if it still fails, show only the result table.
- Follow-up questions inherit the metric, period, and filters of the previous question unless stated otherwise.
- Questions about the future are answered with the forecast in section 9 and marked as an estimate.
- Questions unrelated to the business's data are declined briefly with "Shopilot chỉ trả lời câu hỏi về dữ liệu bán hàng của cửa hàng bạn." and suggested relevant questions.
- Read-only queries (SELECT) only, 10-second timeout, at most 1,000 rows displayed.
- Sent to the LLM: the data catalog, at most 5 sample values per column, and query results up to 200 rows. **Never send whole tables.**

## 9. Recommendations

- Recomputed after each import, column confirmation, or product merge. Signals missing a required role are skipped without an error.
- Fixed thresholds in the MVP:

| Signal | Condition | Area |
|---|---|---|
| Declining product | Revenue down ≥ 25% for two consecutive months | Product |
| Rising product | Up ≥ 30% vs. last month and ≥ 5% of revenue | Product, Restock |
| Slow mover | No sales in the last 30 days, sold before that | Product |
| Few-product dependence | Top 3 products ≥ 60% of revenue | Product |
| Upcoming peak season | Same period last year ≥ 50% above the monthly average, ≤ 45 days away | Restock |
| Many small orders | ≥ 35% of orders below 50% of AOV | Promotion |
| Strong weekday | Best weekday ≥ 30% above the worst | Promotion |
| Channel shift | A channel's share changes ≥ 10 percentage points vs. last month | Channel |
| High returns | A product's return rate ≥ 2× average, with ≥ 20 orders | Product |
| Returning customers | Share of revenue from customers with ≥ 2 orders | Customer |

- Model-based signals from the time-series analysis ([ADR-0009](../adr/0009-time-series-recommendations.md)). The analysis models the shop's daily revenue and the daily revenue of up to 12 main products (top revenue in the last 90 days, first sold ≥ 12 weeks before the latest date), over at most the last 730 days, and needs ≥ 42 days of data:
  1. **EDA:** weekly decomposition (trend and seasonal strength), autocorrelation, Mann–Kendall trend test with Theil–Sen slope on the last 12 weekly totals, demand class (Syntetos–Boylan), outliers (Hampel), calendar effects of Vietnamese events (Tết, double days, pay period, public holidays) with a 90% bootstrap interval.
  2. **Features:** lags ≥ the horizon, rolling statistics, weekday, Vietnamese events, time index.
  3. **Models:** seasonal naive and the 28-day average (baselines), Holt–Winters, ridge regression on the features, and their ensemble.
  4. **Backtest:** rolling origin (8 folds of 7 days, 4 folds of 28 days); the model with the lowest MASE is used; its forecast interval is split-conformal at 80% (at least ±5%).

| Signal | Condition | Area | Horizon |
|---|---|---|---|
| Revenue forecast | The shop's forecast for the next 7 (Day) / 28 (Month) days; interval half-width ≤ 35% | Restock | Day, Month |
| Demand forecast | A product's forecast ≥ 15% above / below its last 7 / 28 days, by a model with lower MASE than both baselines; half-width ≤ 35% | Restock / Product | Day, Month |
| Demand anomaly | The shop's or a product's last 7 days outside the conformal band of the forecast made from the data before them (calibrated on the earlier folds), and ≥ 20% off | Restock / Product | Day |
| Trend shift | Mann–Kendall p < 0.05 and Theil–Sen slope ≥ 2% of the mean week, on the last 12 weekly totals; skipped for a product whose rising/declining rule already fired | Product | Month |
| Calendar effect | The 90% bootstrap interval of an event's lift excludes 0 and \|lift\| ≥ 5%; Month only for events in the next 30 days | Promotion | Month, Year |

- Model-based signals carry a **method**, shown as "Cách tính": a plain name and a plain explanation of why the finding can be trusted, for shop owners (no technical terms), and technical details (model, test, scores) behind "Chi tiết kỹ thuật". Their confidence: forecasts `high` when the backtest WAPE ≤ 15% and the model beats both baselines, `medium` when WAPE ≤ 30%, else `low`; trend `high` when p < 0.01, else `medium`; anomaly `high` when the deviation is ≥ 2× the band; calendar effect `high` with ≥ 10 event days. Forecast amounts are rounded to 100.000đ (from 10.000.000đ) or 1.000đ.
- If the analysis fails, the rule signals are shown alone.

- Each recommendation has: title, finding, evidence (numbers, query), action, estimated impact (may be empty), assumptions, confidence.
- **Confidence:** `low` when < 30 related orders, or < 12 months of data for seasonal signals; `high` when ≥ 100 orders and ≥ 3 months; otherwise `medium`. For `low`, add "tín hiệu sớm, chưa đủ để kết luận" (early signal, not enough to conclude).
- **Horizons:** Day (last 7 days of data), Month (last 3 months), Year (same period last year; shown only with ≥ 12 months of data).
- Sort: the revenue forecast first, then estimated impact descending, then confidence. At most 2 recommendations of the same signal and 10 per horizon.
- **Chatbot forecast (Q&A):** next month = average of the last 3 months × (same month last year / last year's monthly average); without 12 months of data, drop the seasonal factor. Show a ±15% range. The recommendation cards use the backtested models above instead; the chatbot keeps this formula until a follow-up task aligns it.
- A recommendation the user marks "Không phù hợp" (not relevant) is not shown again until its signal changes.

## 10. Evaluation

- A set of ≥ 50 questions on the sample workspace. Each question has an anchor date, an expected numeric answer, an expected period, and a category (lookup, relative time, comparison, ranking, multi-filter, follow-up, colloquial phrasing, no data).
- A question counts as correct when the number is within 0.1% (or 1đ) and the period is right. For no-data questions, correct means the chatbot reports not found.

## 11. Abuse limits and guardrails

Decided in [ADR-0011](../adr/0011-deterministic-guardrails-and-structured-logging.md). The client IP is the one Caddy forwards. Days run 00:00–24:00 `Asia/Ho_Chi_Minh`. Counters live in memory and reset when the backend restarts.

| Rule | Counted per | Limit | Response (HTTP 429, `Retry-After`) |
|---|---|---|---|
| Failed sign-ins | email + IP | 5 failures / 15 min; a success resets it. While locked, the password is not checked | `TOO_MANY_LOGIN_ATTEMPTS` "Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút." |
| Sign-in attempts | IP | 30 / 15 min | `RATE_LIMITED` |
| Sign-ups | IP | 60 / hour (loose on purpose: a judging room shares one IP) | `RATE_LIMITED` |
| "Dùng thử ngay" | IP | 60 / hour (loose on purpose: a judging room shares one IP) | `RATE_LIMITED` |
| Questions, burst | workspace | 10 / minute | `RATE_LIMITED` |
| Questions, daily | workspace | 100 / day | `QUESTION_QUOTA_EXCEEDED` "Bạn đã dùng hết lượt hỏi hôm nay. Vui lòng quay lại vào ngày mai." |
| Uploads | workspace | 20 / hour | `RATE_LIMITED` |
| Any `/api/v1/*` request | IP | 600 / minute | `RATE_LIMITED` |

`RATE_LIMITED` message: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút." Question limits count every valid question, whatever the answer kind.

**OpenAI budget.** All model calls share a daily token budget (`LLM_DAILY_TOKEN_BUDGET`, default 3,000,000 input + output tokens) that survives restarts. When it is used up, no model is called until the next day: the chatbot answers with kind `error` and "Shopilot đang tạm hết lượt trả lời hôm nay. Vui lòng thử lại sau."; column role detection uses the rules only. Each call also has an output-token cap and a 30,000-character input cap.

**Chatbot guardrails** (applied in this order; none adds a model call):

| Guard | Rule | When it fires |
|---|---|---|
| Input clean-up | Control and zero-width characters removed, spaces collapsed | always, silently |
| Instruction attack | The question clearly tries to override instructions ("bỏ qua hướng dẫn", "ignore previous instructions", "system prompt", "hãy đóng vai"…) | answered as unrelated (section 8 message) without calling the model |
| Untrusted data | Every value from uploaded files sent to the model is marked as data, never instructions, and cut to 80 characters | always |
| Scope | The plan's `out_of_scope` covers code requests, role-play, opinions or advice not based on the shop's data, questions about the assistant, other shops | section 8 message |
| Numbers | Section 8 rule | retry once, then the result table |
| Answer shape | ≤ 1,200 characters; no links or email addresses; no code or HTML; no talk about instructions | retry once, then the result table |
| Suggested follow-ups | Each ≤ 120 characters, at most 3, same number and shape checks | the failing ones are dropped |
