# SHP-039: Structured logs, abuse limits and chatbot guardrails

| Field | Value |
|---|---|
| Status | in review |
| Priority | P0 |
| Feature | F01, F02, F03, F07 (`specs/features.md`) |
| Area | backend, ai-services, frontend, contracts, specs, infra |
| Owner | Tran Duc Quan |
| Depends on | SHP-004, SHP-012, SHP-027 |
| Branch | feat/SHP-039-logging-guardrails |

## Goal
The public demo cannot be used to drain the OpenAI budget, guess passwords or steer the chatbot into off-topic, injected or invented answers, and one request ID traces any request across backend and ai-services logs.

## Scope
**In:** rate limits and 429 responses, daily token budget, Q&A guardrails and v2 prompts, JSON logs with request IDs in backend and ai-services, Caddy headers and access log, frontend 429 messages, eval questions for guardrails, specs §11, ADR-0011, runbook.
**Out:** Content-Security-Policy (P1), CAPTCHA, a log aggregation stack, an LLM moderation step.

## References
- Design: `docs/superpowers/specs/2026-12-02-logging-guardrails-design.md` · Plan: `docs/superpowers/plans/2026-12-02-logging-guardrails.md`
- Specs: `specs/domains.md` §8, §11; `specs/features.md` F01, F02, F03, F07
- Contracts: `TooManyRequests` response; `Error.code` `TOO_MANY_LOGIN_ATTEMPTS`, `RATE_LIMITED`, `QUESTION_QUOTA_EXCEEDED`
- ADRs: ADR-0002, ADR-0005, ADR-0008, ADR-0011

## Acceptance criteria
- [x] Every rule in `specs/domains.md` §11 is enforced, answers 429 with `Retry-After` and its Vietnamese message, and has a table-driven unit test and an integration test.
- [x] A locked sign-in does not check the password; a judging room on one IP (20 demos × 10 questions in an hour) is never limited.
- [x] The daily token budget survives restarts, resets at 00:00 Vietnam time, tolerates a missing or corrupt file, and over budget returns the budget message without calling OpenAI.
- [x] Q&A guards (§11 table) each have tests; instruction attacks are refused without a model call; ordinary questions with "bỏ qua" or "hướng dẫn" are still answered.
- [x] backend and ai-services log one JSON line per event with `service`, `event`, `request_id`, `workspace_id`; one question's `request_id` appears in both services; a test proves no fixture cell value reaches any log line.
- [x] Frontend shows the 429 messages in sign-in, sign-up, "Dùng thử ngay", upload and chat (component tests; not yet checked visually at 1440px).
- [x] Caddy sends the security headers and a JSON access log without cookies.
- [x] Eval accuracy on the original questions does not drop; the new guard questions pass.
- [x] `pnpm lint && pnpm typecheck && pnpm test` and ai-services ruff, pyright, pytest pass.

## Log
- 2026-12-02: Implemented. Eval (paid run): 98.5% (64/65) before, 100% (75/75) after with 10 new guard questions; p90 7.73 s. The eval found that `max_output_tokens` 600 cut answers (caps raised, cut replies fall back to the template). Local smoke run (demo → question → injection) confirmed one `request_id` across backend and ai-services, no answer values in logs, and found Vietnamese log lines dropped on a cp1252 stdout (fixed). A whole-branch review found guard false positives ("Giá bán bây giờ là…"), an unwritable budget path in the production container and a split budget count; all fixed with tests. Open: `signup_ip` 10/hour may be tight for a judging room (business rule, needs a decision); 1440px visual check of the 429 states.
