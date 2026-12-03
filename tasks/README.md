# Tasks

One file per task. A task is the unit an agent and a developer work on together: one branch, one PR, one owner.

## Naming

`tasks/SHP-<nnn>-<slug>.md`, for example `tasks/SHP-007-column-confirmation.md`.
- `nnn`: 3 digits, increasing, never reused.
- `slug`: kebab-case English, ≤ 5 words.
- Branch: `<type>/SHP-<nnn>-<slug>`, for example `feat/SHP-007-column-confirmation`.

## Status

| Status | Meaning | Who sets it |
|---|---|---|
| `todo` | Ready; dependencies done or not blocking | Planner |
| `in_progress` | Branch created, work started | Owner |
| `in_review` | PR open, local checks pass | Owner |
| `done` | Merged, CI green, all AC met | Reviewer |
| `blocked` | Waiting on something; reason written in the Log | Anyone |

Update the status in **both** the task file and the index table below.

## Rules

- A task covers **one feature or one technical slice**, small enough to finish in ≤ 1 day.
- A task never redefines business rules. It **links** to `specs/`, `contracts/` and `adr/`; if those are wrong or missing, fix them first (see `AGENTS.md`).
- Acceptance criteria are concrete and testable. Copy the relevant AC from `specs/features.md` and add technical AC.
- Work on P1 tasks only after every P0 task is `done` or `in_review`.
- When a task changes behavior, the same PR updates `specs/`, `contracts/` and `docs/`.

## Template

Copy this into a new file:

```markdown
# SHP-<nnn>: <Title>

| Field | Value |
|---|---|
| Status | todo |
| Priority | P0 |
| Feature | F<nn> (`specs/features.md`) |
| Area | frontend / backend / ai-services |
| Owner | <name> |
| Depends on | SHP-<nnn>, … |
| Branch | feat/SHP-<nnn>-<slug> |

## Goal
<1–2 sentences: what the user or the system can do after this task.>

## Scope
**In:** <what this task delivers>
**Out:** <what it explicitly does not do, and which task does>

## References
- Specs: `specs/domains.md` §<n>, `specs/features.md` F<nn>
- Contracts: `<METHOD> <path>` in `contracts/openapi.yaml`; `<Event>` in `contracts/events.md`
- ADRs: `adr/<nnnn>-<slug>.md`

## Acceptance criteria
- [ ] <copied or derived from specs/features.md>
- [ ] <technical: tests, performance, error handling>

## Test plan
- Unit: <rule tables / functions covered>
- Integration: <endpoints covered>
- Manual: <steps to verify in the browser, if UI>

## Log
- <YYYY-MM-DD> <who>: <decision, blocker, or note>
```

## Team

| Owner | Role | Owns |
|---|---|---|
| **A** | Backend & Deploy | `backend/`, `infra/`, CI/CD, and the deterministic data pipeline in `ai-services/` (reading, import, catalog, product merging, overview, signals) |
| **B** | AI & Frontend | `frontend/`, the Q&A pipeline, metrics and time rules (ADR-0005), sample data and the evaluation set |

Replace A and B with names. Each task has exactly one owner; tasks that touched both sides are split (UI parts are SHP-025 to SHP-031). Shared files (`contracts/`, `specs/`, `DESIGN.md`) change only through a PR reviewed by the other person.

## Index

Plan: 29/11 foundation · 30/11 data in · 01/12 answers and recommendations · 02/12 hardening, feature freeze in the evening · 03/12 submission.

| ID | Title | Feature | Area | Owner | Priority | Depends on | Day | Status |
|---|---|---|---|---|---|---|---|---|
| SHP-032 | Frontend scaffold and shared repo configs | — | frontend, root | B | P0 | — | 29/11 AM | done |
| SHP-001 | Backend, ai-services and infra scaffold | — | backend, ai-services, infra | A | P0 | 032 | 29/11 AM | done |
| SHP-003 | Sample dataset and ground truth | F02 | ai-services, data | B | P0 | — | 29/11 AM | done |
| SHP-027 | Backend data proxy (mirroring rule) | F03–F10 | backend | A | P0 | 001 | 29/11 | done |
| SHP-024 | Design tokens, app shell, shared components | — | frontend | B | P0 | 032 | 29/11 | done |
| SHP-004 | Auth and sessions (API) | F01 | backend, ai-services | A | P0 | 001 | 29/11 | done |
| SHP-025 | Sign-in and sign-up pages | F01 | frontend | B | P0 | 024 (MSW until 004) | 29/11 | done |
| SHP-002 | Deploy skeleton over HTTPS | — | infra | A | P0 | 001 | 29/11 PM | done |
| SHP-005 | File reading and value normalization | F03 | ai-services | A | P0 | 001 | 30/11 | done |
| SHP-010 | Semantic views, metrics and time resolution | — | ai-services | B | P0 | 001, 003 | 30/11 | done |
| SHP-006 | Column role detection and staging | F04 | ai-services | A, B | P0 | 005 | 30/11 | done |
| SHP-007 | Column confirmation and commit (API, events) | F04 | ai-services | A | P0 | 006 | 30/11 | done |
| SHP-008 | Upload page and import report | F03 | frontend | B | P0 | 024 (MSW until 007) | 30/11 | done |
| SHP-026 | Column confirmation and product-merge UI | F04, F05 | frontend | B | P0 | 024 (MSW until 007, 015) | 30/11 | done |
| SHP-009 | Data catalog and relationship detection | — | ai-services | B | P0 | 007 | 30/11 | done |
| SHP-035 | Reader and normalizer fixes for POS exports | F03 | ai-services | A | P0 | 005 | 30/11 | done |
| SHP-036 | MSW mocks and landing on the POS sample numbers | F02, F09, F07, F10 | frontend | B | P0 | 003, 034 | 30/11 | done |
| SHP-012 | Q&A pipeline (ADR-0005) | F07 | ai-services | B | P0 | 010 (009 for live data) | 30/11–01/12 | done |
| SHP-029 | Conversations and messages API | F07, F08, F11 | backend | B | P0 | 004, 027 (mock until 012) | 01/12 | done |
| SHP-011 | Demo workspace (clone sample, demo login) | F02 | ai-services, backend | B | P0 | 003, 004, 007 | 01/12 | in_review |
| SHP-015 | Product merging (suggest, confirm, apply) | F05 | ai-services | B | P0 | 009 | 01/12 | done |
| SHP-016 | Overview service | F09 | ai-services | B | P0 | 010 | 01/12 | done |
| SHP-017 | Signals and recommendations engine | F10 | ai-services | B | P0 | 010 | 01/12 | done |
| SHP-013 | Chat page, charts, suggestions | F07 | frontend | B | P0 | 024 (MSW until 029) | 01/12 | done |
| SHP-014 | Show calculation (trace + panel) | F08 | ai-services, frontend | B | P0 | 012, 013 | 01/12 | done |
| SHP-030 | Overview page | F09 | frontend | B | P0 | 024 (MSW until 016) | 01/12 | done |
| SHP-033 | Workspace rulebook (detectors, storage, API) | F04, F06, F08 | ai-services | A, B | P0 | 006, 009 | 01/12 | in_review |
| SHP-034 | Data questions in F04 and "Quy tắc dữ liệu" tab | F04, F06, F08 | frontend | B | P0 | 026, 031 (MSW until 033) | 01/12 | done |
| SHP-019 | Evaluation set and runner | F13 | ai-services | B | P0 | 003, 012 | 01/12–02/12 | done |
| SHP-018 | Recommendations page | F10 | frontend | B | P0 | 024 (MSW until 017) | 02/12 | done |
| SHP-028 | Landing page with "Dùng thử ngay" | F02 | frontend | B | P0 | 024, 011 | 02/12 | done |
| SHP-020 | Manage data API (tables, batches, delete workspace) | F06 | ai-services, backend | B | P0 | 007, 015 | 02/12 | done |
| SHP-031 | Manage data page | F06 | frontend | B | P0 | 024 (MSW until 020) | 02/12 | done |
| SHP-021 | Demo-flow E2E test and hardening | — | all | A | P0 | 011, 013, 014, 018, 030 | 02/12 | todo |
| SHP-039 | Structured logs, abuse limits and chatbot guardrails | F01, F02, F03, F07 | all | A | P0 | 004, 012, 027 | 02/12 | done |
| SHP-037 | Time-series models for strategy recommendations | F10 | ai-services, contracts, frontend | B | P0 | 023 | 02/12 | done |
| SHP-038 | Read dates, money, numbers and status in any common shop format | F03, F04 | ai-services, contracts, specs | A | P0 | 033 | 02/12 | done |
| SHP-041 | Restore overwritten rows when an import batch is deleted; auto-refresh "Lần nhập" | F06 | ai-services, frontend | A, B | P0 | 031, 037 | 03/12 | done |
| SHP-022 | Conversation history UI | F11 | frontend | B | P1 | 013, 029 | after P0 | done |
| SHP-023 | Recommendation feedback | F12 | ai-services, frontend | B | P1 | 017, 018 | after P0 | done |
| SHP-040 | Export recommendations as PDF | F14 | frontend | B | P1 | 037 | 03/12 | done |
| SHP-042 | Mobile and tablet layout for the signed-in app | — | frontend | B | P1 | 024, 013, 030, 031 | 03/12 | done |
| SHP-043 | Name single-sheet Excel tables after the file, not "Sheet1" | F03 | ai-services | A | P0 | 005 | 03/12 | done |

### Day by day

| Day | A — Backend & Deploy | B — AI & Frontend |
|---|---|---|
| **29/11** | 001 (on top of B's 032) → 027 → 004 → 002 | 032 → 024 → 025 → 003 |
| **30/11** | 005 → 006 → 007 → 009 | 010 (first: everything numeric depends on it) → 012 start → 008 → 026 |
| **01/12** | 029 → 011 → 015 → 016 → 017 | 012 finish → 013 → 014 → 030 → 019 start |
| **02/12** | 020 → 021 (E2E, deploy check) → fix bugs from B's tests | 018 → 028 → 031 → run eval, tune prompts; **freeze in the evening** |
| **03/12** | README (pre-existing assets, libraries, AI tools), user-guide PDF, final deploy and demo-account check | Evaluation report, demo video (3 min), slides (10 pages) |

### Sync points
- **29/11 morning:** B merges SHP-032 (root configs + frontend); A builds SHP-001 on top, only adding backend, ai-services, infra and CI jobs.
- **30/11 noon:** B merges SHP-010 (`semantic/`, `qa/time.py`); A uses it in SHP-016/017 next day.
- **30/11 evening:** first real import of the sample files end to end (A) feeding B's Q&A work.
- **01/12 evening:** frontend switches from MSW to real endpoints for overview and chat.
- **02/12 noon:** E2E run on the deployed site; only bug fixes after that.

### If behind schedule, cut in this order
1. SHP-031: show tables and batches only; keep "Xóa workspace" for later.
2. SHP-015: suggest groups by normalized-name matching only (no embeddings).
3. SHP-012: drop the `custom_sql` path; unsupported questions get `not_found`.
4. SHP-018/017: hide the "Năm nay" tab.
5. SHP-028: minimal landing (headline + "Dùng thử ngay").

Task files exist for SHP-001 to SHP-005, SHP-008, SHP-013, SHP-018, SHP-022, SHP-024 to SHP-028, SHP-030 to SHP-032, SHP-035 to SHP-043. The others are created from the template when their work starts (`todo` → `in_progress`).

Frontend tasks may start before their backend endpoints exist by mocking the contract with MSW (`frontend/src/mocks/`), using the sample numbers in `DESIGN.md`.
