# Architecture Decision Records

Decisions that shape the code. Agents follow every **accepted** ADR whose `scope` matches the files they change (see `AGENTS.md`).

## Index

| ID | Title | Status | Scope |
|---|---|---|---|
| [ADR-0001](0001-architecture-style.md) | Split Shopilot into three services with per-workspace DuckDB on one host | accepted | `frontend/**`, `backend/**`, `ai-services/**`, `infra/**` |
| [ADR-0002](0002-tech-stack.md) | Adopt the Shopilot tech stack | accepted | `**/package.json`, `ai-services/pyproject.toml`, `infra/**`, `ai-services/src/shopilot/llm/**` |
| [ADR-0003](0003-folder-structure.md) | Use a feature-oriented monorepo folder structure | accepted | `**` |
| [ADR-0004](0004-testing-strategy.md) | Test rules as tables, mock the LLM, measure Q&A with an eval set | accepted | `**/*.test.ts`, `backend/test/**`, `frontend/e2e/**`, `ai-services/tests/**`, `ai-services/eval/**` |
| [ADR-0005](0005-qa-architecture.md) | Use a semantic layer and LLM query plans for the Q&A chatbot | accepted | `ai-services/src/shopilot/{semantic,qa,db,llm}/**` |
| [ADR-0006](0006-linked-order-and-line-tables.md) | Build the semantic views from linked order and line tables | accepted | `ai-services/src/shopilot/{semantic,catalog,importing}/**` |
| [ADR-0007](0007-workspace-rulebook.md) | Ask the user about shop-specific data conventions and keep the answers as a workspace rulebook | accepted | `ai-services/src/shopilot/{importing,semantic,catalog,rules}/**` |
| [ADR-0008](0008-contest-hosting-on-t3-medium.md) | Host the contest deployment on one t3.medium with manual deploys | accepted | `infra/**`, `docs/runbook.md`, `.github/workflows/deploy.yml`, `{frontend,backend,ai-services}/Dockerfile` |
| [ADR-0009](0009-time-series-recommendations.md) | Add backtested time-series models to strategy recommendations | accepted | `ai-services/src/shopilot/signals/**`, `ai-services/src/shopilot/recommendations/**` |
| [ADR-0010](0010-deterministic-cell-parsing-and-unparsed-values.md) | Parse cells with deterministic multi-format rules and ask about the cells they cannot read | accepted | `ai-services/src/shopilot/{importing,rules}/**` |
| [ADR-0011](0011-deterministic-guardrails-and-structured-logging.md) | Guard the public demo with deterministic limits, a token budget, layered Q&A checks and structured logs | accepted | `backend/src/{lib,app.ts,routes,clients}/**`, `ai-services/src/shopilot/{observability,llm,qa}/**`, `ai-services/prompts/**`, `infra/Caddyfile` |
| [ADR-0012](0012-keep-overwritten-rows-for-batch-deletion.md) | Keep overwritten rows in a history schema so deleting a batch restores them | proposed | `ai-services/src/shopilot/importing/**`, `ai-services/src/shopilot/catalog/manage.py` |

## Rules

- File name: `NNNN-kebab-case-title.md`, numbered in order, never reused. Create from [template.md](template.md).
- Status flow: `proposed` → `accepted` (by a decider) → optionally `superseded` (by a newer ADR) or `rejected`.
- Accepted ADRs are not edited in substance. To change a decision, write a new ADR that `supersedes` it and set `superseded_by` on the old one. Typos, links and `scope` corrections are allowed, with a Changelog line.
- Keep each ADR short (≤ 2 pages). Rules go under **Implementation rules** as MUST / MUST NOT / SHOULD so agents can check them.
- Update this index in the same PR as the ADR.
