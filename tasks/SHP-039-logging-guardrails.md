# SHP-039: Structured logs, abuse limits and chatbot guardrails

| Field | Value |
|---|---|
| Status | in progress |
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
- [ ] Every rule in `specs/domains.md` §11 is enforced, answers 429 with `Retry-After` and its Vietnamese message, and has a table-driven unit test and an integration test.
- [ ] A locked sign-in does not check the password; a judging room on one IP (20 demos × 10 questions in an hour) is never limited.
- [ ] The daily token budget survives restarts, resets at 00:00 Vietnam time, tolerates a missing or corrupt file, and over budget returns the budget message without calling OpenAI.
- [ ] Q&A guards (§11 table) each have tests; instruction attacks are refused without a model call; ordinary questions with "bỏ qua" or "hướng dẫn" are still answered.
- [ ] backend and ai-services log one JSON line per event with `service`, `event`, `request_id`, `workspace_id`; one question's `request_id` appears in both services; a test proves no fixture cell value reaches any log line.
- [ ] Frontend shows the 429 messages in sign-in, sign-up, "Dùng thử ngay", upload and chat.
- [ ] Caddy sends the security headers and a JSON access log without cookies.
- [ ] Eval accuracy on the original questions does not drop; the new guard questions pass.
- [ ] `pnpm lint && pnpm typecheck && pnpm test` and ai-services ruff, pyright, pytest pass.

## Log
