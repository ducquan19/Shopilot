# SHP-044: Pre-answered sample conversations in "Dùng thử ngay"

| Field | Value |
|---|---|
| Status | in review |
| Priority | P0 |
| Feature | F02, F11 (`specs/features.md`) |
| Area | contracts, ai-services, backend, specs, docs |
| Owner | Tran Duc Quan |
| Depends on | SHP-011, SHP-029 |
| Branch | feat/SHP-044-sample-conversations |

## Goal
A visitor who clicks "Dùng thử ngay" finds 5 conversations in "Lịch sử" of the chat page (3–5 turns each, everyday language, with follow-ups), so they see what the chatbot answers before typing a question.

## Scope
**In:** `manifest.json → sampleConversations`; `build_sample_workspace.py` asks them through the real Q&A pipeline and writes `answers/` and `conversations.json` next to the sample warehouse; internal `clone-sample` copies `answers/` and returns the conversations (contract `SampleConversation`); backend stores them in the demo transaction.
**Out:** conversations for "Dùng dữ liệu mẫu" in owner workspaces, any frontend change, Q&A or prompt changes.

## References
- Specs: `specs/features.md` F02, F11
- Contracts: `openapi.yaml` internal `POST .../clone-sample` now returns `SampleConversation[]` (additive)
- ADRs: 0005 (numbers come only from query results: every sample answer comes from the pipeline)

## Acceptance criteria
- [x] A new "Dùng thử ngay" workspace lists the sample conversations newest-first in the order of the manifest, each with its turns in order (`demo.int.test.ts`).
- [x] Stored messages keep the sample `answerId`, and clone copies `answers/`, so "Xem dữ liệu gốc" and follow-ups work (`test_clone_sample.py`, `demo.int.test.ts`).
- [x] A sample built without conversations clones as before and returns `[]`.
- [x] "Dùng dữ liệu mẫu" in an owner workspace adds no conversations.
- [x] Lint, typecheck and tests pass (TS and ai-services).
- [ ] After deploy, the sample is rebuilt on the server (`docs/runbook.md`) and the printed answers are checked.

## Log
- 2026-12-03: Built after feature freeze at the owner's request. Conversations use fixed periods because answers are stored at build time (`now` = 14/09/2026 20:00). Eval set not run: no Q&A, prompt, metric or time change.
- 2026-12-03: Local build answered all 18 turns (17 `answer`, 1 `not_found`), and the numbers match `expected.json` (08/2026 revenue, channels, orders, AOV, cancellation rate, gross profit, "Trà sữa trân châu (L)" +307,1%). The ranking question asks for revenue: with "bán chạy" the follow-up "Còn tháng 7 thì sao?" ranked by revenue while the first turn ranked by quantity.
