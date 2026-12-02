---
id: ADR-0003
title: "Use a feature-oriented monorepo folder structure"
status: accepted
date: 2026-11-29
deciders: [Quan]
supersedes: []
superseded_by: null
tags: [structure, conventions]
scope:
  - "**"
---

# ADR-0003: Use a feature-oriented monorepo folder structure

## TL;DR
One repository; each service has a fixed layout organized by feature or domain module, with one-way dependencies between layers. New code goes into the folder named below for its kind; agents never invent new top-level or second-level folders.

## Context
- Several people and agents work in parallel (ADR-0001); without a fixed layout each task puts files somewhere new.
- Domain modules come from `specs/domains.md` §1 and ADR-0005 (semantic layer, Q&A).

## Decision

```
shopilot/
├── AGENTS.md · DESIGN.md · README.md · .env.example
├── package.json · pnpm-workspace.yaml          # workspaces: frontend, backend, packages/*
├── specs/ · contracts/ · adr/ · tasks/ · docs/
├── data/sample/                 # raw sample files (xlsx, csv) + build notes; no real customer data
├── infra/                       # docker-compose.yml, Caddyfile, deploy.sh, ec2-setup.md
├── .github/workflows/           # ci.yml, deploy.yml
├── packages/
│   └── api-types/               # GENERATED from contracts/openapi.yaml (pnpm gen:api); never edit by hand
├── frontend/
│   ├── src/
│   │   ├── app/                 # routes only (thin): page.tsx, layout.tsx, loading.tsx, error.tsx
│   │   │   ├── (public)/        # /, /login, /signup
│   │   │   └── (app)/           # /overview, /chat, /chat/[conversationId], /recommendations,
│   │   │                        # /data, /data/upload, /data/imports/[batchId]
│   │   ├── features/            # one folder per feature: auth, overview, chat, recommendations, imports, data
│   │   │   └── <feature>/       # components/, hooks/ (TanStack Query), <feature>.types.ts
│   │   ├── components/
│   │   │   ├── ui/              # shadcn/ui primitives (button, card, dialog…)
│   │   │   ├── charts/          # Tremor wrappers using DESIGN.md tokens
│   │   │   └── shell/           # top-nav, bottom-tab-bar, demo-banner, page-header
│   │   ├── lib/                 # api.ts (typed client), format.ts (VN numbers/dates), query-client.ts, utils.ts
│   │   └── styles/              # globals.css with Tailwind theme from DESIGN.md
│   └── e2e/                     # Playwright specs
├── backend/
│   ├── src/
│   │   ├── server.ts · app.ts · config.ts
│   │   ├── routes/              # auth.ts, me.ts, workspace.ts, conversations.ts, data-proxy.ts, health.ts
│   │   ├── services/            # auth, session, workspace, chat (business logic of backend)
│   │   ├── clients/             # ai-services.ts (typed internal client)
│   │   ├── db/                  # schema.ts, client.ts, migrations/
│   │   ├── jobs/                # expire-demo-workspaces.ts
│   │   └── lib/                 # errors.ts, password.ts, logger.ts
│   └── test/                    # *.int.test.ts (integration, real Postgres)
└── ai-services/
    ├── pyproject.toml · uv.lock
    ├── src/shopilot/
    │   ├── main.py · config.py
    │   ├── api/                 # FastAPI routers (one per contract area), deps.py, schemas.py (GENERATED)
    │   ├── events/              # bus.py, handlers.py (contracts/events.md)
    │   ├── jobs/                # clean_staged.py
    │   ├── workspace/           # paths.py, store.py (create, delete, clone sample)
    │   ├── importing/           # readers/ (excel, csv, sql), normalize.py, roles.py, fingerprint.py, dedup.py, commit.py
    │   ├── catalog/             # describe.py, relationships.py
    │   ├── products/            # grouping.py
    │   ├── semantic/            # views.py (v_tx, v_orders), metrics.py
    │   ├── qa/                  # plan.py, time.py, compile.py, custom_sql.py, validate.py, answer.py, number_check.py, pipeline.py
    │   ├── overview/            # service.py
    │   ├── signals/             # detectors.py, recommendations.py, forecast.py
    │   ├── db/                  # connection.py, sandbox.py (only place that opens DuckDB)
    │   ├── llm/                 # client.py, prompts.py (only place that calls OpenAI)
    │   └── formatting/          # vn.py (money, percent, dates for answer text)
    ├── prompts/                 # versioned prompt files: <name>.v<N>.md
    ├── tests/                   # mirrors src/shopilot/: tests/qa/test_time.py, tests/db/test_sandbox.py…
    ├── eval/                    # questions.yaml, run.py, results/
    └── scripts/                 # build_sample.py, gen_schemas.py
```

### Implementation rules
- **MUST**: put new code in the folder this ADR names for its kind; do not create new top-level folders, or new folders directly under `src/` / `src/shopilot/`.
- **MUST**: keep dependencies one-way.
  - frontend: `app/` → `features/` → `components/` and `lib/`. `components/` never imports from `features/`; features never import each other.
  - backend: `routes/` → `services/` → `db/` and `clients/`.
  - ai-services: `api/` and `events/` → domain modules (`importing`, `catalog`, `products`, `qa`, `overview`, `signals`, `workspace`) → `semantic/` → `db/`. `qa`, `overview` and `signals` never import each other. Only `db/` imports `duckdb`; only `llm/` imports `openai`.
- **MUST**: never edit generated files (`packages/api-types/**`, `ai-services/src/shopilot/api/schemas.py`); regenerate with `pnpm gen:api`.
- **MUST**: prompts live in `ai-services/prompts/` and are loaded by name and version through `llm/prompts.py`; never inline prompt text in code.
- **SHOULD**: naming: TS files kebab-case (`kpi-card.tsx`), React components PascalCase; Python modules snake_case; URL routes in English kebab-case (UI text stays Vietnamese).
- **SHOULD**: unit tests next to TS code (`*.test.ts(x)`); Python tests in `ai-services/tests/` mirroring the source path.

### Code examples
✅ Do:
```ts
// frontend/src/features/overview/components/kpi-row.tsx
import { KpiCard } from "@/components/charts/kpi-card";
import { formatMoney } from "@/lib/format";
```

❌ Don't:
```ts
// a feature importing another feature, and a route doing data work → tangled, hard to change
import { useAnswer } from "@/features/chat/hooks/use-answer";   // inside features/overview
```

## Alternatives considered
| Option | Why rejected |
|---|---|
| Layer-first frontend (`components/`, `hooks/`, `services/` at top) | Features spread across many folders; parallel tasks collide |
| Separate repositories per service | Contracts and specs drift; harder for agents to see everything |
| Python `ai-services` as flat modules without `src/` layout | Import ambiguity in tests; `src/` layout is the uv/pytest default |

## Consequences
- **Positive**: every task knows where its files go; parallel work collides less; boundaries are checkable with grep.
- **Negative**: some small features have nearly empty folders; generated files must be kept in sync.
- **Follow-up**: SHP-001 creates this skeleton, path aliases (`@/`), and lint rules for import boundaries (`eslint-plugin-boundaries` or `import/no-restricted-paths`).

## Verification
- `grep -rln "import duckdb\|from duckdb" ai-services/src | grep -v /db/` returns nothing.
- `grep -rln "import openai\|from openai" ai-services/src | grep -v /llm/` returns nothing.
- ESLint import-boundary rules pass in CI.

## Exceptions & escalation
- Ask a human before: adding a top-level or second-level folder, a new workspace package, or a new ai-services domain module.

## Revisit when
- A folder holds more than ~20 files, or a new service is added (needs ADR-0001 revision).

## References
- ADR-0001 · ADR-0002 · ADR-0005 · `AGENTS.md` · `docs/architecture.md` §5

## Changelog
- 2026-11-29: Proposed by Quan
