---
id: ADR-0001
title: "Split Shopilot into three services with per-workspace DuckDB on one host"
status: accepted
date: 2026-11-29
deciders: [Quan]
supersedes: []
superseded_by: null
tags: [architecture, infra, data]
scope:
  - "frontend/**"
  - "backend/**"
  - "ai-services/**"
  - "infra/**"
---

# ADR-0001: Split Shopilot into three services with per-workspace DuckDB on one host

## TL;DR
Shopilot runs as three services: `frontend` (Next.js UI), `backend` (TypeScript API, auth, Postgres), `ai-services` (Python data and AI work, one DuckDB file per workspace). They talk only through the contracts in `contracts/` and are deployed together with Docker Compose on one EC2 host. Reasons: the web part and the data/AI part can be built in parallel by different people, Python is the best fit for file parsing and the DataMate pipeline, and one host keeps operations trivial for a 4-day build.

## Context
- Feature freeze 02/12/2026; judges must use the product online (`specs/product-vision.md`).
- Data work (Excel/CSV/SQL parsing, DuckDB, text-to-SQL, embeddings) is Python-native and reuses the team's DataMate pipeline; the team builds web UI in TypeScript.
- User data has any structure and must be isolated per business (`specs/domains.md` §1–5, `specs/user-roles.md`).
- Traffic during judging is small (7 judges + team); reliability matters more than scale.

## Decision
1. **Three deployables**, responsibilities as in `docs/architecture.md` §2:
   - `frontend`: UI only, calls `/api/v1/*` on the same origin.
   - `backend`: public API, auth, sessions, workspaces, conversations in **Postgres**; proxies `data` endpoints to ai-services (mirroring rule in `contracts/openapi.yaml`).
   - `ai-services`: internal API; import pipeline, catalog, semantic layer, Q&A, overview, recommendations; **one DuckDB file per workspace** under `/data/workspaces/<workspaceId>/`.
2. **Contract-first:** `contracts/openapi.yaml` and `contracts/events.md` are written before code; services never read each other's code or databases.
3. **Async work stays in-process** inside ai-services (no broker); the frontend polls (`contracts/events.md`).
4. **One host:** Docker Compose (Caddy, frontend, backend, ai-services, Postgres) on one AWS EC2 instance with a persistent EBS volume (details in ADR-0002).

### Implementation rules
- **MUST**: `frontend` calls only `/api/v1/*`; never ai-services, Postgres or OpenAI directly.
- **MUST**: `backend` never parses uploaded files, computes metrics, opens DuckDB or calls OpenAI.
- **MUST**: `ai-services` is reachable only on the internal Docker network and rejects requests without a valid `X-Internal-Token`.
- **MUST**: `ai-services` takes `workspaceId` only from the internal URL path, validates it as a UUID, and touches only that workspace's directory.
- **MUST**: services keep durable state only in Postgres (backend) or the workspace directory (ai-services). On startup, ai-services re-runs idempotent handlers for batches left in `processing` or `committing`.
- **MUST NOT**: add a message broker, cache server or extra service without a new ADR.
- **SHOULD**: one HTTP call from backend to ai-services per public request.

### Code examples
✅ Do:
```ts
// backend: resolve the workspace from the session, then proxy
const { workspaceId } = await requireSession(req);
return aiServices.get(`/internal/v1/workspaces/${workspaceId}/overview`, { query: req.query });
```

❌ Don't:
```ts
// backend computing business data itself → duplicates ai-services logic, numbers drift
const rows = await duckdb.all(`SELECT SUM(amount) FROM ...`);
```

## Alternatives considered
| Option | Why rejected |
|---|---|
| Single Python service (FastAPI also serving auth and the UI API) | Simpler to deploy, but blocks the TS developers and mixes auth with data code; kept as the fallback if the team shrinks |
| Single Next.js app with API routes calling Python scripts | Process management and file handling get fragile; no clear boundary for agents |
| Shared Postgres for user data (schema per workspace) | Slower analytical queries, harder isolation and cloning than one DuckDB file per workspace |
| Serverless (Lambda, Fargate without volumes) | DuckDB files need a persistent local disk; cold starts break the 10 s answer budget |
| Message broker (Redis, SQS) for events | Unneeded at this scale; more moving parts to operate |

## Consequences
- **Positive**: parallel work by contract; strong data isolation; demo cloning is a file copy; one machine to deploy and debug.
- **Negative**: one host is a single point of failure; ai-services runs one worker process (DuckDB single writer); the proxy adds a small latency.
- **Follow-up**: ADR-0002 (stack and hosting), ADR-0003 (folders), health checks and restart policy in `infra/`.

## Verification
- `grep -rn "internal/v1\|OPENAI\|duckdb" frontend/src` returns nothing.
- `grep -rni "openai\|duckdb" backend/src` returns nothing.
- Integration test: a request to ai-services without `X-Internal-Token` returns 401; with a non-UUID workspace id returns 400.

## Exceptions & escalation
- Ask a human before: adding a service or datastore, exposing ai-services publicly, moving logic across service boundaries.

## Revisit when
- More than ~50 concurrent users, or more than one ai-services worker is needed, or the product must survive a host failure.

## References
- `docs/architecture.md` · `contracts/openapi.yaml` · `contracts/events.md` · `specs/domains.md` §1

## Changelog
- 2026-11-29: Proposed by Quan
