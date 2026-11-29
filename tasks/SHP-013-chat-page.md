# SHP-013: Chat page, charts, suggestions

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F07 (and the F08 panel) (`specs/features.md`) |
| Area | frontend |
| Owner | B |
| Depends on | SHP-024 (MSW until SHP-029) |
| Branch | feat/SHP-013-chat-page |

## Goal
The owner asks questions about the shop in Vietnamese and gets answers with numbers, charts or tables, the data date, follow-up suggestions and a way to see how each number was calculated.

## Scope
**In:** `app/(app)/chat/page.tsx` with `features/chat/`: empty state "Bạn muốn biết gì về cửa hàng?" with the 4 suggestions (`GET /api/v1/chat/suggestions`); composer (max 500 characters, Enter to send, prefilled from `?q=`); conversation created on the first question (`POST /api/v1/conversations`), questions sent to `POST /api/v1/conversations/{id}/messages`; answers per `Answer.kind` (answer, not_found / no_data with "Dữ liệu hiện có:", out_of_scope, error); numbers in bold; visual as line chart, bar chart or table per `Visual.type`; "Dữ liệu đến …"; up to 3 follow-up chips; "Đang phân tích…"; "Có lỗi, vui lòng thử lại" with retry; "Xem cách tính" panel (`Trace`) and "Xem dữ liệu gốc" (`GET /api/v1/messages/{id}/source-rows`); MSW handlers answering the F07 must-answer questions.
**Out:** conversation history `/chat/[conversationId]` (F11, P1, SHP-022), the Q&A pipeline (SHP-012), backend conversations API (SHP-029).

## References
- Specs: `specs/features.md` F07, F08 · Contracts: chat endpoints, `Message`, `Answer`, `Visual`, `Trace`, `RowSet` · `DESIGN.md` → Components (Chat, Calculation panel), Screens 3 · `docs/design/chat*.html`

## Acceptance criteria
- [x] Question box accepts Vietnamese with or without diacritics; follow-ups use the same conversation.
- [x] Each answer shows the text with bold numbers, a table or chart when the result has ≥ 2 rows (line for time series, bar for groups, table otherwise), the anchor date, and 2–3 follow-ups.
- [x] "Đang phân tích…" while processing; system errors show "Có lỗi, vui lòng thử lại", never technical text.
- [x] "Xem cách tính" shows periods, anchor, metric definition, tables, SQL, row count; "Xem dữ liệu gốc" shows up to 50 rows (F08).
- [x] Works against MSW for the F07 must-answer questions; matches `DESIGN.md` at 1440px (checked in Chrome).
- [ ] Works against the real API (after SHP-029 and SHP-012).

## Test plan
- Unit: bold-number splitting, cell formats, data date, calculation details (tables).
- Component: suggestions, answer with chart and panel, source rows, table answer + follow-up in the same conversation, not found, error + retry, `?q=` prefill.

## Log
- 2026-11-29 B: created from the template when work started; implemented against MSW. The F08 panel UI is included here because the components existed (SHP-014 keeps the trace generation in ai-services).
  - Texts not in `specs/`/`DESIGN.md`: "Đây là số ước tính.", "Chỉ hiển thị 1.000 dòng đầu", "Dữ liệu gốc", "Tối đa 50 dòng đã dùng để tính câu trả lời.", "Thử lại"; anchor rule wording "(hôm nay)", "(theo câu hỏi)".
- 2026-11-29 B: marked done. Still open, to verify later: Works against the real API (after SHP-029 and SHP-012).
