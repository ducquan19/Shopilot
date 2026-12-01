# SHP-029: Conversations and messages API

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F07, F08, F11 (`specs/features.md`) |
| Area | backend (+ ai-services starter questions) |
| Owner | B (taken over from A on 01/12) |
| Depends on | SHP-004, SHP-027, SHP-012 |
| Branch | feat/SHP-029-conversations-api |

## Goal
The chatbot works through the backend: conversations and messages are stored per workspace, each question goes to ai-services with the last 5 turns, and the history can be reopened and deleted.

## Scope
**In:**
- Postgres `conversations` and `messages` (migration `0001_conversations`, schema approved on 01/12): a message keeps the contract `Answer` (jsonb) and its `answer_id`.
- `POST/GET /api/v1/conversations`, `GET/DELETE /api/v1/conversations/{id}`, `POST …/{id}/messages`, `GET /api/v1/messages/{id}/source-rows`, all scoped to the session's workspace (other workspaces → 404).
- Question 1–500 characters (`VALIDATION_ERROR`); the last 5 answered turns, oldest first, as `history`; `now` set by the backend; ai-services failure or 30 s timeout → stored `kind = error` answer (not a history turn); the first question becomes the title (80 characters).
- Conversations without a question are not listed. Deleting an owner's workspace deletes its chat history (demo users cascade).
- ai-services `GET /internal/v1/workspaces/{id}/chat/suggestions`: the 4 starter questions of DESIGN.md (already proxied).
**Out:** UI (SHP-013, SHP-022, done).

## Acceptance criteria
- [x] Integration tests: create/list/open, title, history of 5 answered turns, error answers, validation, workspace isolation, delete, source rows mapping and 404s, workspace deletion removes history; starter questions.
- [x] Live smoke test (backend + ai-services + OpenAI on the sample workspace): demo sign-in 0,2 s, answers in 7,7 s and 9,3 s, the follow-up "Thế còn tháng 7?" keeps the comparison with tháng 2, 50 source rows, history listed.

## Log
- 2026-12-01: created; owner changed from A to B. Implemented.
- 2026-12-01: merged into main; done.
