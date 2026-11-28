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
| Transaction table | `transaction` table | A table with an `event_time` column and either `amount` or (`quantity` + `unit_price`) |
| Reference table | `reference` table | Any other table (product list, customer list…) |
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

- **Formats:** `.xlsx`, `.xls`, `.csv`, `.sql`. Max 20 MB per file, 10 files per upload, 500,000 rows per workspace. For a multi-sheet Excel file, each sheet is a table; empty sheets are skipped.
- **`.sql` files:** only `CREATE TABLE` and `INSERT` are accepted. Any other statement rejects the whole file with a clear error.
- **CSV:** auto-detect encoding (UTF-8, UTF-16, Windows-1258) and delimiter (`,` `;` tab).
- **Dates:** read `dd/mm/yyyy`, `yyyy-mm-dd`, Excel serial numbers, with or without time. If day/month is ambiguous, default to **day before month**, unless values in the column prove otherwise.
- **Money:** strip `đ ₫ VND` and thousands-separator dots; `1tr2` = 1,200,000, `50k` = 50,000. Store as integer VND. VND only.
- **Status:** map to `completed`, `cancelled`, `returned`, `pending`. Values that cannot be mapped are treated as `completed` and listed in the import report. **If a table has no `status` column, every row is `completed`.**
- **Channel:** taken from the `channel` column; if there is none, use the source name the user gives the file at import (defaults to the file name).
- **Merging and deduplication:** a file with the same column set as an existing table is **appended to that table**. Within a table, rows with the same `record_id` (and the same `product`, if present) are **overwritten** by the new row. Tables without `record_id` deduplicate by full row content.
- **Order-level amounts:** if `amount` is identical on every row of the same `record_id`, then `amount` is the whole order's total and **is counted only once per order**.
- **Table relationships:** detected automatically from column names, data types, and value overlap. Users do not declare join keys.
- Every row can be traced back to its import batch and source file.

## 5. Product merging

- After each import, the system suggests groups of product names that look like the same product (from the `product` columns of all tables).
- The user confirms **once**: accept, remove names from the group, or reject the group. The choice is remembered; a known name in a later import is merged automatically.
- After confirmation, every metric, answer, and recommendation **aggregates by group**, displayed under the shortest name in the group. Unconfirmed names are separate products.

## 6. Metrics

Computed over **all transaction tables** in the workspace, unless the question filters by channel or table. "Completed" means `status = completed`.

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
| Gross profit `gross_profit` | `revenue − Σ(quantity × cost)` | quantity, cost |

- "Doanh thu", "doanh số", "tiền bán được", "kiếm được" (all mean revenue / money earned) map to `revenue`.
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
- Questions unrelated to the business's data are declined briefly, with suggested relevant questions.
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

- Each recommendation has: title, finding, evidence (numbers, query), action, estimated impact (may be empty), assumptions, confidence.
- **Confidence:** `low` when < 30 related orders, or < 12 months of data for seasonal signals; `high` when ≥ 100 orders and ≥ 3 months; otherwise `medium`. For `low`, add "tín hiệu sớm, chưa đủ để kết luận" (early signal, not enough to conclude).
- **Horizons:** Day (last 7 days of data), Month (last 3 months), Year (same period last year; shown only with ≥ 12 months of data).
- Sort by estimated impact descending, then by confidence. At most 10 recommendations per horizon.
- **Forecast:** next month = average of the last 3 months × (same month last year / last year's monthly average); without 12 months of data, drop the seasonal factor. Show a ±15% range.
- A recommendation the user marks "Không phù hợp" (not relevant) is not shown again until its signal changes.

## 10. Evaluation

- A set of ≥ 50 questions on the sample workspace. Each question has an anchor date, an expected numeric answer, an expected period, and a category (lookup, relative time, comparison, ranking, multi-filter, follow-up, colloquial phrasing, no data).
- A question counts as correct when the number is within 0.1% (or 1đ) and the period is right. For no-data questions, correct means the chatbot reports not found.
