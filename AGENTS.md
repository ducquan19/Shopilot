# AGENTS.md

Guidance for AI coding agents working in this repository. Humans: see [README.md](README.md).

## Project overview

Shopilot is a web app for Vietnamese SME owners and small online sellers: they upload Excel/CSV/SQL files of any structure, then ask questions about their business in Vietnamese and get verifiable answers, a business overview, and strategy recommendations. The Q&A chatbot is the main feature. See [specs/product-vision.md](specs/product-vision.md).

**Deadline:** feature freeze on the evening of 02/12/2026, submission on 03/12/2026. Only **P0** features in `specs/features.md` until all P0 work is done.

## Repository map

| Path | Purpose |
|---|---|
| `specs/` | **Source of truth** for business logic: vision, domains, features, user roles |
| `contracts/` | **Source of truth** for interfaces: `openapi.yaml` (HTTP API), `events.md` (async events) |
| `adr/` | Accepted architecture decisions. Index: [adr/README.md](adr/README.md) |
| `tasks/` | One file per task (`tasks/SHP-<nnn>-<slug>.md`) with acceptance criteria and status |
| `DESIGN.md` | **Source of truth** for UI: design tokens, components, layout and screens (Google Stitch DESIGN.md format) |
| `docs/` | Developer and user documentation. Start with [docs/architecture.md](docs/architecture.md) |
| `frontend/` | Next.js (App Router) + React + TypeScript + Tailwind CSS + shadcn/ui, charts with Tremor. UI only; no business logic, no LLM calls |
| `backend/` | Node.js + TypeScript API + Postgres: auth, sessions, workspaces, conversation history; streams uploads and forwards data work to `ai-services` |
| `ai-services/` | Python + FastAPI + DuckDB (one file per workspace) + OpenAI: import pipeline, data catalog, metrics and time resolution, semantic layer and Q&A via LLM query plans ([ADR-0005](adr/0005-qa-architecture.md)), signals and recommendations |
| `ai-services/eval/` | Evaluation question set and runner (F13) |
| `data/sample/` | Sample dataset used by "Dùng thử ngay" (F02) and by the evaluation set |

## Read before coding

1. **The task**: `tasks/<task-id>.md`. Its acceptance criteria define "done".
2. **Relevant specs**: `specs/features.md` (find the feature ID, e.g. F07), `specs/domains.md` (rules for that area), `specs/user-roles.md` (permissions).
3. **Contracts**: `contracts/openapi.yaml` and/or `contracts/events.md` if you touch an API or event.
4. **ADRs**: check [adr/README.md](adr/README.md) for any **Accepted** ADR whose `scope` matches the files you are changing, and follow its Implementation rules.
5. **Frontend tasks**: [DESIGN.md](DESIGN.md) for tokens, components and the target screen.

Specs are written in English, but Vietnamese text in quotes (column names, time expressions, UI messages, test questions) is **literal**. Use it exactly as written; never translate it.

### Precedence when sources conflict
`contracts/` > `adr/` (Accepted) > `specs/` > `DESIGN.md` > `tasks/` > existing code.
For UI: `specs/` decides behavior and UI text; `DESIGN.md` decides visual style and layout.
If two sources conflict, **stop and report the conflict**. Do not resolve it by guessing.

## Commands

Run from the repository root unless noted. The scaffolding task must create these scripts exactly as named.

| Purpose | Command |
|---|---|
| Install (TS) | `pnpm install` |
| Install (Python) | `cd ai-services && uv sync` |
| Dev servers | `pnpm dev` (frontend + backend), `cd ai-services && uv run fastapi dev src/shopilot/main.py` |
| Test (TS) | `pnpm test` |
| Lint + typecheck (TS) | `pnpm lint && pnpm typecheck` |
| Run a single package | `pnpm --filter <package> <script>` |
| Regenerate API types (TS + Pydantic) | `pnpm gen:api` |
| Test (Python) | `cd ai-services && uv run pytest` |
| Lint + typecheck (Python) | `cd ai-services && uv run ruff check . && uv run ruff format --check . && uv run pyright` |
| Evaluation set (F13) | `cd ai-services && uv run python -m eval.run` |

## Workflow

1. Read the task and the relevant specs, contracts and ADRs.
2. If the task is ambiguous or contradicts a spec/contract/ADR, ask before writing code.
3. For API changes: update `contracts/openapi.yaml` **first**, run `pnpm gen:api`, then implement.
4. Implement in small, focused changes. Do not refactor unrelated code.
5. Add or update tests alongside the change.
6. Run lint, typecheck and tests, and fix all failures before reporting done.
7. If you touched the Q&A pipeline, prompts, metrics or time resolution, run the evaluation set and report the accuracy before and after.
8. Update docs and the task status (see Definition of Done).

## Conventions

### Code
- TypeScript in `strict` mode. **No `any`**: use `unknown` and narrow, or define a proper type.
- Python 3.12 with type hints on every function; `pyright` in strict mode for `ai-services/`.
- Types for API payloads come from / must match `contracts/openapi.yaml` (generate TS types; Pydantic models in Python).
- Formatting: Prettier for TS, `ruff format` for Python. Do not hand-format.
- Names: code identifiers in English; domain terms use the names in `specs/domains.md` section 2 (`Workspace`, `ImportBatch`, `DataCatalog`, `SemanticRole`…).
- Errors: never show stack traces or technical messages to users; use the Vietnamese messages defined in `specs/`.

### Domain rules (non-negotiable)
- **Numbers come only from query results.** The LLM never produces a number that is not in, or directly computed from, a query result (`specs/domains.md` section 8).
- **Workspace isolation is enforced server-side**, never by trusting LLM-generated SQL.
- **Q&A follows [ADR-0005](adr/0005-qa-architecture.md):** the LLM returns a JSON query plan; code resolves periods, compiles SQL over the semantic views `v_tx` / `v_orders`, and runs it in the DuckDB sandbox. The LLM never writes metric formulas, `status` filters or dates.
- **LLM-generated SQL is read-only** (single `SELECT`/`WITH`, allowlisted views only), runs only through the sandbox, with a 10-second timeout.
- **Never send whole tables to the LLM.** Only the data catalog, ≤ 5 sample values per column, and ≤ 200 result rows.
- All LLM calls live in `ai-services/`. Prompts live in versioned files, not inline strings.
- Metrics are defined only in `semantic/metrics.py` and periods computed only by `qa/time.py::resolve_period` (both in `ai-services/`). Q&A, overview and recommendations reuse them; never redefine them elsewhere.
- DuckDB connections are opened only in `ai-services/.../db/`; nowhere else calls `duckdb.connect`.
- Money is integer VND; dates use the `Asia/Ho_Chi_Minh` time zone.
- UI text is Vietnamese.

### UI
- Use only the tokens in `DESIGN.md` (colors, typography, radius, spacing), mapped once into the Tailwind theme. **No hard-coded hex colors, font sizes or shadows** in components.
- Build from the components named in `DESIGN.md` (`kpi-card`, `answer-card`, `recommendation-card`…); reuse before creating new ones.
- Navigation is the top nav only. **No sidebar.**
- **Responsive:** every signed-in screen follows all four rows of `DESIGN.md` → Layout: bottom tab bar under 640px, compact top nav under 1024px, full top nav from 1024px. Check new UI at 390px as well as 1440px.
- Layouts stay fluid: never set fixed page widths; use the grid, `max-w-[1280px]` and Tailwind breakpoints (`lg`, `xl`).
- Number and date formats follow `DESIGN.md` (`182.450.000đ`, `+12,3%`, `15/11/2026`) through shared formatter functions.
- Every data view has loading, empty and error states as described in `specs/features.md` and `DESIGN.md`.

### Testing
- Every new or changed API endpoint MUST have an integration test.
- Bug fixes MUST include a test that fails without the fix.
- Every rule table in `specs/domains.md` (import normalization, metrics, time expressions, signal thresholds) MUST have table-driven unit tests covering each row.
- LLM calls are mocked in unit and integration tests; real calls only in the evaluation set.
- Do not delete or skip existing tests to make the suite pass.

### Commits & PRs
- [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`
- Include the task ID: `feat(ai-services): resolve relative time expressions [SHP-012]`
- Scopes: `frontend`, `backend`, `ai-services`, `contracts`, `specs`, `adr`, `design`, `docs`.
- One logical change per commit.

## Boundaries

### ✅ Always
- Follow Accepted ADRs and the contracts.
- Keep changes within the scope of the current task.
- Run lint, typecheck and tests before declaring done.
- Keep the main demo flow in `specs/features.md` working.

### ⚠️ Ask a human first
- Changing anything in `contracts/` beyond what the task requires, especially breaking changes.
- Deviating from an Accepted ADR (propose a new ADR in `adr/` using [adr/template.md](adr/template.md) instead).
- Changing `specs/` business rules.
- Adding, removing or upgrading dependencies.
- Changing the system database schema or migrations (users, workspaces, import batches, catalog). Tables holding users' uploaded data are created dynamically by design and are not migrations.
- Changing CI, build or deployment configuration.
- Changing tokens or adding components in `DESIGN.md`.
- Starting P1 work while any P0 feature is unfinished.

### 🚫 Never
- Commit secrets, API keys or `.env` files.
- Silently change a contract or business rule to make the code easier.
- Disable lint rules, type checks or tests to get a green build.
- Edit the substance of an Accepted ADR (supersede it with a new one).
- Log the contents of user data (log only questions, timings and errors).
- Execute non-SELECT SQL produced by an LLM, or SQL from uploaded `.sql` files other than `CREATE TABLE` and `INSERT`.
- Commit real customer data; only the sample dataset in `data/sample/`.

## Definition of Done

- [ ] All acceptance criteria in `tasks/<task-id>.md` are met.
- [ ] `pnpm lint && pnpm typecheck && pnpm test` pass with no errors.
- [ ] `ai-services` lint, typecheck and `pytest` pass with no errors (if touched).
- [ ] Evaluation accuracy did not drop (if Q&A, prompts, metrics or time resolution were touched).
- [ ] New/changed APIs are reflected in `contracts/openapi.yaml`; new/changed events in `contracts/events.md`.
- [ ] UI changes match `DESIGN.md` and were checked at 1440px: no horizontal scroll, no overlapping or cut-off text.
- [ ] `specs/` and `docs/` updated if behavior changed.
- [ ] A new ADR was proposed if an architectural decision was made.
- [ ] Task status updated in `tasks/<task-id>.md`.
