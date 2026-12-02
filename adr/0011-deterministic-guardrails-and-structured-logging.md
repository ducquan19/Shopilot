---
id: ADR-0011
title: "Guard the public demo with deterministic limits, a token budget, layered Q&A checks and structured logs"
status: proposed
date: 2026-12-02
deciders: [Tran Duc Quan]
supersedes: []
superseded_by: null
tags: [security, observability, qa, llm]
scope:
  - "backend/src/lib/**"
  - "backend/src/app.ts"
  - "backend/src/routes/**"
  - "backend/src/clients/**"
  - "ai-services/src/shopilot/observability/**"
  - "ai-services/src/shopilot/llm/**"
  - "ai-services/src/shopilot/qa/**"
  - "ai-services/prompts/**"
  - "infra/Caddyfile"
---

# ADR-0011: Guard the public demo with deterministic limits, a token budget, layered Q&A checks and structured logs

## TL;DR
The contest demo is public and "Dùng thử ngay" needs no account, so anyone can spend OpenAI money, guess passwords or try to steer the chatbot. We add in-code rate limits, a daily token budget, deterministic guardrails around the Q&A pipeline and correlated JSON logs, with no new dependencies and no extra model call. Design: `docs/superpowers/specs/2026-12-02-logging-guardrails-design.md`.

## Context
- One host, one backend process, one ai-services worker ([ADR-0008](0008-contest-hosting-on-t3-medium.md)): in-memory counters are authoritative.
- Q&A already limits what the model can do ([ADR-0005](0005-qa-architecture.md)): JSON plan, code-built SQL, read-only sandbox, number check. Prompt injection cannot be prevented outright; the goal is that a fooled model cannot cause harm.
- `ai-services` had no logging configuration, so `info` logs (token usage) were dropped, and nothing linked a backend request to its ai-services work.
- Answer p90 must stay < 10 s, and feature freeze is 02/12/2026: no new dependencies.

## Decision
1. Backend enforces the limits in `specs/domains.md` §11 with a fixed-window in-memory limiter (`backend/src/lib/rate-limit.ts`) and answers 429 with `Retry-After` and the contract `Error` body.
2. Every OpenAI call checks a daily token budget persisted in `/data/workspaces/.llm_usage.json` before calling, and records usage after. Over budget, no model is called.
3. Q&A applies the guards of `specs/domains.md` §11 in order: input clean-up, instruction-attack patterns (short-circuit to `out_of_scope`), untrusted-data marking, scope rules in the plan prompt, number check, answer shape check, follow-up check.
4. All services log one JSON object per line with `ts`, `level`, `service`, `event`, `request_id`, `workspace_id`. Backend creates or accepts `X-Request-ID` (UUID only) and forwards it to ai-services.
5. Caddy adds security headers and a JSON access log without cookies or authorization headers.

### Implementation rules
- **MUST**: limits, codes and messages come from `specs/domains.md` §11 and are defined once (`backend/src/lib/rate-limit.ts`).
- **MUST**: a locked sign-in answers 429 without loading the user or verifying the password.
- **MUST**: every OpenAI call goes through `llm/client.py`, which checks the budget, sets `max_output_tokens` and rejects input over 30,000 characters.
- **MUST**: a budget-file read or write failure never fails a request; it logs `error` and continues.
- **MUST**: values that came from uploaded files are sent to a model only under the `untrusted_data` key, each string ≤ 80 characters.
- **MUST**: answer text and follow-ups pass the number check and `qa/guards.py::output_problems` before reaching the user.
- **MUST NOT**: add a model call to enforce a guardrail.
- **MUST NOT**: log cell or sample values, query results, model output text, passwords, cookies, tokens or raw emails (emails only as a 12-hex SHA-256 prefix). Question text may be logged.
- **MUST**: log only events of the catalog in the design doc §5.1 at `info` or above, via `observability/logs.py::log_event` (ai-services) or `request.log` with the event name as the message (backend).
- **MUST NOT**: echo or log an `X-Request-ID` that is not a UUID.
- **SHOULD**: keep instruction-attack patterns narrow; every new pattern gets a negative test with an ordinary business question.

### Code examples
✅ Do:
```python
log_event(LOGGER, "qa.answered", question=question, outcome=outcome, ms=ms, guards=fired)
```

❌ Don't:
```python
LOGGER.info("answer %s rows=%s", text, result.rows)  # model output and user data in logs
```

## Alternatives considered
| Option | Why rejected |
|---|---|
| `@fastify/rate-limit`, `@fastify/helmet`, `structlog` | Covers only the infrastructure part; new dependencies on freeze day |
| An LLM moderation or guard call | +1–2 s and cost per question; does nothing against invented numbers |
| Rate limiting in Caddy | Needs a custom Caddy build with a plugin; cannot key by workspace |

## Consequences
- **Positive**: one script cannot drain the budget or lock others out; one `request_id` traces a question across services; answers cannot show links, code or numbers not computed by code.
- **Negative**: limits reset when the backend restarts; pattern-based attack detection misses rephrased attacks (the later layers still apply).
- **Follow-up**: Content-Security-Policy (P1); tune limits after the contest from `rate_limit.hit` and `llm.budget` logs.
