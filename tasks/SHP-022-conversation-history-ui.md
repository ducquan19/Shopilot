# SHP-022: Conversation history UI

| Field | Value |
|---|---|
| Status | done |
| Priority | P1 |
| Feature | F11 (`specs/features.md`) |
| Area | frontend |
| Owner | B |
| Depends on | SHP-013, SHP-029 (MSW until SHP-029) |
| Branch | feat/SHP-022-conversation-history-ui |

## Goal
Users can come back to earlier questions: list, reopen, continue and delete conversations.

## Scope
**In:** "Lịch sử" popover in the Hỏi đáp header (no sidebar, per `DESIGN.md`) listing conversations named after the first question (`GET /api/v1/conversations`) with a delete action and confirmation (`DELETE /api/v1/conversations/{id}`); route `app/(app)/chat/[conversationId]/page.tsx` reopening a conversation (`GET /api/v1/conversations/{id}`) and continuing it; a new conversation gets its `/chat/{id}` URL after the first question; "Cuộc trò chuyện mới"; not-found and error states; MSW handlers.
**Out:** the conversations API (SHP-029).

## References
- Specs: `specs/features.md` F11 · Contracts: conversations endpoints · `DESIGN.md` → Layout (top nav only, no sidebar)

## Acceptance criteria
- [x] Conversations are listed per workspace, named after the first question.
- [x] Users can start (“Cuộc trò chuyện mới”), reopen (`/chat/{id}`) and delete conversations.
- [ ] Works against the real API (after SHP-029).

## Test plan
- Component: URL after the first question and listing; reopen and continue in the same conversation; delete current → new chat; new conversation clears the thread; not found.

## Log
- 2026-11-29 B: created from the template. **P1 started before all P0 work is done, at the user's explicit request** (AGENTS.md → Ask a human first). MSW keeps conversations in memory, so they disappear on a full page reload in mock mode.
  - Texts not in `specs/`/`DESIGN.md`: "Lịch sử", "Cuộc trò chuyện mới", "Chưa có cuộc trò chuyện nào", "Xóa cuộc trò chuyện?", "… sẽ bị xóa vĩnh viễn.", "Không tìm thấy cuộc trò chuyện này".
- 2026-11-29 B: marked done. Still open, to verify later: Works against the real API (after SHP-029).
