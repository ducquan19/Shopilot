# SHP-001: Backend, ai-services and infra scaffold

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | — (foundation) |
| Area | backend, ai-services, infra |
| Owner | A |
| Depends on | SHP-032 (root configs and frontend, owner B) |
| Branch | chore/SHP-001-backend-ai-infra-scaffold |

## Goal
A clean checkout installs, lints, typechecks, tests and starts all three services with the tools in ADR-0002 and the folders in ADR-0003, and CI runs the same checks on every PR.

## Scope
**In:**
- pnpm workspace (`frontend`, `backend`, `packages/api-types`); `ai-services` uv project with `src/shopilot/` layout.
- The folder skeleton of ADR-0003 (empty modules with `__init__.py` / `index.ts` where needed).
- Tooling: ESLint + Prettier + import-boundary rules (ADR-0003), `tsc` strict, Vitest, Playwright installed (no specs yet); ruff, pyright strict, pytest.
- `pnpm gen:api`: `openapi-typescript` → `packages/api-types`, `datamodel-code-generator` → `ai-services/src/shopilot/api/schemas.py`.
- Health endpoints: `GET /api/health` (backend; checks Postgres and ai-services), `GET /internal/health` (ai-services).
- `infra/docker-compose.yml` for local dev (Postgres 17), `.env.example` with every variable from `docs/architecture.md` §7.
- `.github/workflows/ci.yml`: lint, typecheck, unit and integration tests with a Postgres service; no `OPENAI_API_KEY`.
- `docs/local-development.md`: install, env, run, test, `pnpm gen:api`.

**Out:** root configs and `frontend/` (already done in SHP-032; extend shared configs only via a PR reviewed by B), deployment (SHP-002), design tokens and UI (SHP-024), any feature code, database tables (SHP-004).

## References
- ADR-0001, ADR-0002, ADR-0003, ADR-0004 · `AGENTS.md` → Commands · `contracts/openapi.yaml`

## Acceptance criteria
- [x] Every command in `AGENTS.md` → Commands works on a clean checkout, exactly as named.
- [x] `pnpm dev` serves the frontend placeholder page and `GET /api/health` returns 200 with Postgres and ai-services up.
- [x] `pnpm gen:api` regenerates both TS types and Pydantic models; generated files compile and are marked "do not edit".
- [x] Import-boundary lint fails on a deliberate violation (e.g. `features/a` importing `features/b`), then the violation is removed.
- [x] CI passes on the PR in < 10 minutes.

## Test plan
- Unit: one trivial test per package to prove the runners work.
- Integration: health endpoints (backend with real Postgres; ai-services with TestClient).
- Manual: fresh clone → follow `docs/local-development.md` end to end.

## Log
- 2026-11-29: created; owner A (Backend & Deploy).
- 2026-11-29: implementation started on `chore/SHP-001-backend-ai-infra-scaffold`.
- 2026-11-29: scaffold and local health flow implemented; clean-install and CI verification remain.
- 2026-11-29: owner reports install, generation, lint, format, typecheck, and test commands pass; import-boundary lint failure verified.
- 2026-11-29: owner reports CI pipeline green; moved to in_review.
- 2026-11-29: owner merged the PR with CI green; marked done.
- 2026-11-29: acceptance criteria checked after local verification and green PR CI.
