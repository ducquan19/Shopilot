# Features

Detailed business rules are in `domains.md`; roles and permissions are in `user-roles.md`. A feature is done only when it meets **all** of its acceptance criteria (AC).

> The UI is in Vietnamese. Vietnamese text in quotes is literal UI text or test input, so keep it as written. English glosses are in parentheses.

**Priority:** **P0**: required before feature freeze (evening of 02/12/2026). **P1**: done after all P0 work; cutting it must not break the demo flow.

**Main demo flow** (must always work): Home → "Dùng thử ngay" (Try it now) → Overview → ask the chatbot 3 questions → Show calculation → Recommendations.

## List

| ID | Feature | Priority |
|---|---|---|
| F01 | Sign up, sign in | P0 |
| F02 | Try with sample data | P0 |
| F03 | Upload data | P0 |
| F04 | Confirm columns | P0 |
| F05 | Merge products | P0 |
| F06 | Manage data | P0 |
| F07 | Q&A chatbot | P0 |
| F08 | Show calculation | P0 |
| F09 | Business overview | P0 |
| F10 | Strategy recommendations | P0 |
| F11 | Conversation history | P1 |
| F12 | Recommendation feedback | P1 |
| F13 | Evaluation set (internal) | P0 |
| F14 | Export recommendations as PDF | P1 |

---

### F01 - Sign up, sign in
- Sign up with email + password (≥ 8 characters). A duplicate email shows an error.
- Sign up asks for the password twice ("Xác nhận mật khẩu"). If the two do not match, the form shows "Mật khẩu xác nhận không khớp" and nothing is sent; the API still takes only email + password.
- After sign-up, the user is signed in automatically, an empty workspace is created, and the user goes to the upload screen.
- A failed sign-in shows "Email hoặc mật khẩu không đúng" (incorrect email or password).
- After 5 failed sign-ins for one email from one IP within 15 minutes, sign-in is locked for the rest of the window and shows "Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút." Other limits (`domains.md` section 11) show "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút."
- Sign out is available on every page.

### F02 - Try with sample data
- A "Dùng thử ngay" (Try it now) button on the home page: no sign-up needed; it creates a temporary workspace from the sample dataset and goes straight to the Overview in **< 10 seconds**.
- Signing in with the fixed demo account also gets a new temporary workspace.
- Sample dataset: a POS export (≥ 12 months, an order table linked to line tables, plus reference tables such as products and customers) and a small online-orders file from a second channel. At least 1 Excel and 1 CSV file; at least 4 products whose names differ between the two sources. The data must trigger at least 5 signal types from `domains.md` section 9.
- The banner "Bạn đang dùng dữ liệu mẫu" (you are using sample data) is always visible.
- "Dùng thử ngay" is limited per IP (`domains.md` section 11); over the limit it shows "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút."
- The chatbot shows 4 suggested questions that can be answered from the sample data.
- A "Dùng thử ngay" workspace starts with 5 pre-answered conversations in the chat history (F11), 3–5 turns each, asked in everyday language with fixed periods and follow-up questions. They are answered by the real Q&A pipeline when the sample is built, so every number comes from a query, and "Xem dữ liệu gốc" and follow-ups work on them. "Dùng dữ liệu mẫu" in an owner's workspace adds no conversations.

### F03 - Upload data
- Drag and drop or pick files, following the formats and limits in `domains.md` section 4. A file with a wrong format or over the limits shows a per-file error; the other files are still imported.
- Uploads are limited to 20 per hour per workspace; over the limit the upload shows "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút."
- The user names the source of each file (defaults to the file name).
- Shows progress. When done, it reports per table: rows added, overwritten, skipped (with reasons), and the time range covered.
- A 20 MB file finishes processing in < 60 seconds.

### F04 - Confirm columns
- After reading a file, each table shows: original column names, a few sample values, the detected role, and the confidence.
- The user can change each column's role (pick from the role list or "không có vai trò" (no role)).
- **Confirmation is required** when a column is below the confidence threshold or several columns are candidates for the same role. Otherwise there is a "Xác nhận tất cả" (confirm all) button.
- A file with the same column set as before reuses the confirmed result and skips this step.
- A transaction table missing `event_time` or a money column shows a warning listing the metrics that cannot be computed, but can still be imported.
- **Data questions** (`domains.md` section 4.1): below the tables, a "Câu hỏi về dữ liệu" section lists each question with the number of affected rows, up to 5 example rows, and its options as radio buttons. "Xác nhận" stays disabled until every question is answered. Questions already covered by a workspace rule are not asked.
- If the user changes roles so that new questions appear, confirming returns to this step with the new questions; earlier answers are kept.

### F05 - Merge products
- After import, if there are merge suggestions, show "Có N nhóm sản phẩm có thể trùng" (N product groups may be duplicates).
- Each group shows the original names, each name's source, and the confidence. Actions: Accept, Remove a name from the group, Reject.
- After confirmation, the overview, chatbot, and recommendations aggregate immediately on next use.
- Merged groups can be viewed and undone in Manage data.

### F06 - Manage data
- Table list: name, source, row count, time range, assigned roles. Clicking a table shows its first 50 rows.
- Import batch list: time, files. Deleting a batch removes all its rows, restores the rows of earlier batches it overwrote (`domains.md` section 4), and recomputes recommendations.
- Data rules ("Quy tắc dữ liệu" tab): every workspace rule with what it applies to, the chosen option, and when and from which file it was created. The user can change the option or delete the rule; a note says whether the change applies at once or to later imports (`domains.md` section 4.1).
- Delete workspace: the user must type the workspace name to confirm; deletes all data, source files, rules, and chat history.

### F07 - Q&A chatbot
- A question box for Vietnamese, with or without diacritics. Answers follow `domains.md` sections 6–8.
- Each answer has: a short paragraph with the numbers, a table or chart when the result has ≥ 2 rows, the anchor date used, and 2–3 suggested follow-up questions.
- Charts: line chart for time series; bar chart for comparing groups (≤ 12 groups); otherwise a table.
- Shows "đang phân tích…" (analyzing…) while processing. On a system error, show "Có lỗi, vui lòng thử lại" (an error occurred, please try again), never a technical error.
- Questions are limited per workspace (`domains.md` section 11): over 10 per minute the turn shows "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút."; over 100 per day it shows "Bạn đã dùng hết lượt hỏi hôm nay. Vui lòng quay lại vào ngày mai." When the daily OpenAI budget is used up, the answer is "Shopilot đang tạm hết lượt trả lời hôm nay. Vui lòng thử lại sau." Guardrails in section 11 apply to every answer.
- p90 answer time < 10 seconds.
- Must answer at least these correctly: "Tổng doanh thu tháng vừa rồi là bao nhiêu?" (total revenue last month?), "Doanh thu tháng 2 là bao nhiêu?" (revenue in February?), "Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?" (how much higher was last month's revenue than February's?), "Top 5 sản phẩm bán chạy quý này?" (top 5 best-selling products this quarter?), then "Thế còn quý trước?" (what about last quarter?).

### F08 - Show calculation
- A "Xem cách tính" (show calculation) button under every answer with numbers opens: the resolved period (start, end dates), the anchor date, the metric definition, the tables and columns used, the workspace rules applied, the SQL query, and the number of rows involved.
- A button shows up to 50 of the source rows used in the calculation.

### F09 - Business overview
- KPI cards for "tháng vừa rồi" (last month): revenue, order count, AOV, units sold, each with % change vs. the month before. A card with a missing role shows "Chưa có dữ liệu" (no data yet).
- Charts: monthly revenue (full data range), top 10 products by revenue, revenue share by channel.
- Period picker: last month, this quarter, this year, all time.
- Numbers on the overview must match the chatbot's answer for the same metric and period.
- The 3 highest-impact recommendations appear at the bottom, linking to F10.

### F10 - Strategy recommendations
- Three tabs: Hôm nay (Today), Tháng này (This month), Năm nay (This year). The Year tab is hidden with an explanation when there are fewer than 12 months of data.
- Each recommendation card shows every component in `domains.md` section 9; evidence has a "Hỏi chatbot" (ask the chatbot) link that opens the chatbot with a related question prefilled.
- With no recommendations, show "Chưa phát hiện điểm cần chú ý" (nothing needs attention yet) with the reason (e.g. too little data).

### F11 - Conversation history (P1)
- Conversations listed per workspace, named after the first question. Users can start, reopen, and delete conversations.

### F12 - Recommendation feedback (P1)
- Each card has "Hữu ích" (useful) and "Không phù hợp" (not relevant) buttons. "Không phù hợp" hides the card per the rule in `domains.md` section 9.

### F13 - Evaluation set (internal)
- The question set is stored in the repo, per `domains.md` section 10.
- One command runs the whole set and prints: overall accuracy, accuracy per category, the list of wrong answers, and average time.
- The last run's result is saved for use in the slides.

### F14 - Export recommendations as PDF (P1)
- "Đề xuất" has a "Xuất PDF" button, enabled once all three tabs have loaded. It opens the browser's print dialog, where the user saves the report as PDF.
- The report "Báo cáo đề xuất chiến lược kinh doanh" opens with a cover: the workspace name ("Cửa hàng"), "Dữ liệu đến", "Ngày xuất", and a "Tóm tắt" table of every recommendation grouped by tab, with its area and estimated impact.
- Each tab (Hôm nay, Tháng này, Năm nay) then starts on a new page, with every recommendation component from `domains.md` section 9, assumptions included; the method shows its plain-words summary only, not the technical details. A tab with no recommendations or not enough data prints its reason.
- The report is A4, always on the light theme, without the top nav, demo banner or on-screen buttons, with "Trang x / y" in the footer. Numbers come from the same API as the page; no server-side rendering.

---

## General requirements
- Vietnamese UI, optimized for desktop; the chatbot and overview work on screens 375px wide and up.
- Runs online over HTTPS, independent of the team's machines. The main demo flow has no blocking errors.
- Never log the content of user data; log only questions, processing time, and errors.

## Out of MVP scope
Direct API connections to marketplaces or sales software · multiple members per workspace · password reset, email verification · competitor data, market prices · automatically executing actions (changing prices, creating promotions) · currencies other than VND · mobile apps, push notifications · configurable signal thresholds.
