---
id: ADR-0002
title: "Adopt the Shopilot tech stack"
status: accepted
date: 2026-11-29
deciders: [Quan]
supersedes: []
superseded_by: null
tags: [stack, frontend, backend, ai-services, infra, llm]
scope:
  - "package.json"
  - "pnpm-workspace.yaml"
  - "frontend/package.json"
  - "backend/package.json"
  - "packages/*/package.json"
  - "ai-services/pyproject.toml"
  - "ai-services/src/shopilot/llm/**"
  - "infra/**"
  - ".github/workflows/**"
---

# ADR-0002: Adopt the Shopilot tech stack

## TL;DR
TypeScript (Next.js, Fastify, Drizzle, Postgres) for the web side, Python (FastAPI, DuckDB, sqlglot) for data and AI, OpenAI for LLM calls, all on one AWS EC2 host with Docker Compose and Caddy. Choices favor tools the team already knows, typed contracts end to end, and few moving parts.

## Context
- Architecture per ADR-0001; contracts in `contracts/openapi.yaml`.
- Team skills: Next.js, React, Tailwind, Python/LLM; reuse of the DataMate pipeline.
- UI per `DESIGN.md` (Tailwind tokens, shadcn/ui-style components, dashboard charts).
- 4 days to submission: prefer mature, well-documented libraries.

## Decision

| Layer | Choice |
|---|---|
| Runtimes | Node.js 24 LTS, pnpm workspaces; Python 3.12 with uv |
| Frontend | Next.js (App Router) + React + TypeScript strict; Tailwind CSS v4 with `DESIGN.md` tokens; shadcn/ui (Radix) components; Tremor for KPI and charts; lucide-react icons; Be Vietnam Pro via `next/font`; TanStack Query for server state; react-hook-form + zod for forms |
| API types | `openapi-typescript` → `packages/api-types` (generated); `openapi-fetch` typed client in frontend and backend; `datamodel-code-generator` → Pydantic models in ai-services. One command: `pnpm gen:api` |
| Backend | Fastify + `fastify-type-provider-zod`; `@fastify/multipart` (streaming), `@fastify/cookie`; Drizzle ORM + drizzle-kit migrations; Postgres 17; `@node-rs/argon2` for passwords; pino logs (Fastify default) |
| ai-services | FastAPI + Uvicorn (1 worker), Pydantic v2 + pydantic-settings; DuckDB; sqlglot (SQL validation and SQL-dump transpiling); pandas + python-calamine (xlsx/xls), charset-normalizer (CSV encodings); rapidfuzz (name normalization); OpenAI Python SDK |
| LLM | OpenAI Responses API with Structured Outputs. `OPENAI_MODEL_STRONG=gpt-6.1-terra` (query plans, `custom_sql`), `OPENAI_MODEL_FAST=gpt-6-luna` (role detection, answer text, recommendation wording, descriptions), `OPENAI_MODEL_EMBEDDING=text-embedding-3-small` (product names) |
| Quality | ESLint + Prettier, `tsc --noEmit`, Vitest, Playwright; ruff (lint + format), pyright strict, pytest |
| Infra | AWS `ap-southeast-1`; 1 × EC2 `t3.large` (Ubuntu LTS), EBS gp3 50 GB at `/data`, daily snapshots (keep 7); Docker Compose; Caddy 2 (automatic HTTPS); GitHub Actions for CI and SSH deploy |

Versions: the latest stable release of each library on 29/11/2026, pinned by `pnpm-lock.yaml` and `uv.lock`.

### Implementation rules
- **MUST**: add or upgrade dependencies only with human approval (see `AGENTS.md`); never add a second library for a job already covered above (e.g. no axios, no Prisma, no Chart.js, no SQLAlchemy).
- **MUST**: read model names only from the `OPENAI_MODEL_*` env vars; never hard-code a model name in code.
- **MUST**: every OpenAI call goes through `ai-services/src/shopilot/llm/client.py` (timeout 20 s, 1 retry, token usage logged).
- **MUST**: API payload types come from generated code (`pnpm gen:api`); never hand-write types that duplicate `openapi.yaml`.
- **MUST NOT**: use Next.js API routes or server actions for business logic; the frontend calls the backend API.
- **SHOULD**: prefer shadcn/ui and Tremor components styled with `DESIGN.md` tokens over custom components.

### Code examples
✅ Do:
```python
# ai-services: model from settings, call through the shared client
plan = llm.structured(model=settings.openai_model_strong, schema=QueryPlan, messages=msgs)
```

❌ Don't:
```python
# hard-coded model, direct SDK call → no timeout/retry/logging, model swap needs code changes
OpenAI().responses.create(model="gpt-6.2-astra", input=prompt)
```

## Alternatives considered
| Option | Why rejected |
|---|---|
| Express / Hono / NestJS (backend) | Fastify: typed schemas, streaming multipart and performance with less boilerplate than NestJS; Express lacks typing |
| Prisma (ORM) | Heavier engine and migrations; Drizzle is SQL-close and lighter |
| Polars instead of pandas | Faster, but pandas + calamine covers Excel edge cases the team knows; data sizes are small (≤ 500k rows) |
| Frontier models (gpt-6.2-astra / gpt-6.2-sol) for every call | Higher latency and cost; reserved as an upgrade path if eval accuracy is short |
| Vercel + Railway / Render | Splits hosting and data volumes across providers; team chose AWS |
| ECS / EKS | Too much setup for one host and 4 days |

## Consequences
- **Positive**: typed contracts from one source; familiar tools; cheap and simple hosting.
- **Negative**: two languages and toolchains; one EC2 host; dependency on OpenAI availability.
- **Follow-up**: SHP-001 scaffolds these tools and the `pnpm gen:api` script; SHP-002 sets up EC2, Caddy, Compose and CI/CD; confirm in the first eval run that `gpt-6.1-terra` meets the targets.

## Verification
- `pnpm install && pnpm lint && pnpm typecheck && pnpm test` and `cd ai-services && uv sync && uv run pytest` pass on a clean checkout.
- `grep -rn "gpt-\|text-embedding" ai-services/src` returns nothing (models only in env).
- `grep -rn "from openai\|import openai" ai-services/src | grep -v shopilot/llm/` returns nothing.

## Exceptions & escalation
- Ask a human before: adding, removing or upgrading a dependency; changing a model or provider; changing hosting.

## Revisit when
- Eval accuracy < 90% or p90 > 10 s with the chosen models (try `gpt-6.2-sol` for `OPENAI_MODEL_STRONG` first); monthly OpenAI cost exceeds budget; the single host is insufficient.

## References
- ADR-0001 · `docs/architecture.md` §6–7 · `DESIGN.md` · `contracts/openapi.yaml`

## Changelog
- 2026-11-29: Proposed by Quan
- 2026-11-29: Accepted; the documented stack is confirmed for implementation.
