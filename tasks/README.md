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

## Index

Plan: 29/11 foundation · 30/11 data in · 01/12 answers and recommendations · 02/12 hardening, feature freeze in the evening.

| ID | Title | Feature | Area | Priority | Depends on | Day | Status |
|---|---|---|---|---|---|---|---|
| SHP-001 | Monorepo scaffold, lint, test, CI | — | all | P0 | — | 29/11 | todo |
| SHP-002 | Deploy skeleton over HTTPS | — | all | P0 | 001 | 29/11 | todo |
| SHP-003 | Sample dataset and generator | F02 | ai-services | P0 | — | 29/11 | todo |
| SHP-004 | Auth and sessions | F01 | backend, frontend | P0 | 001 | 29/11 | todo |
| SHP-005 | File reading and value normalization | F03 | ai-services | P0 | 001 | 29/11 | todo |
| SHP-006 | Column role detection and staging | F04 | ai-services | P0 | 005 | 30/11 | todo |
| SHP-007 | Column confirmation and commit | F04 | ai-services, backend, frontend | P0 | 006 | 30/11 | todo |
| SHP-008 | Upload UI and import report | F03 | frontend, backend | P0 | 004, 005 | 30/11 | todo |
| SHP-009 | Data catalog and relationship detection | — | ai-services | P0 | 007 | 30/11 | todo |
| SHP-010 | Metrics and time resolution module | — | ai-services | P0 | 001 | 30/11 | todo |
| SHP-011 | Demo workspace (clone sample, "Dùng thử ngay") | F02 | ai-services, backend, frontend | P0 | 003, 004, 007 | 30/11 | todo |
| SHP-012 | Q&A pipeline (DataMate integration) | F07 | ai-services | P0 | 009, 010 | 01/12 | todo |
| SHP-013 | Chat UI, charts, suggestions | F07 | frontend, backend | P0 | 004, 012 | 01/12 | todo |
| SHP-014 | Show calculation | F08 | ai-services, frontend | P0 | 012, 013 | 01/12 | todo |
| SHP-015 | Product merging | F05 | ai-services, frontend | P0 | 009 | 01/12 | todo |
| SHP-016 | Business overview | F09 | ai-services, frontend | P0 | 010 | 01/12 | todo |
| SHP-017 | Signals and recommendations engine | F10 | ai-services | P0 | 010 | 01/12 | todo |
| SHP-018 | Recommendations UI | F10 | frontend | P0 | 017 | 01/12 | todo |
| SHP-019 | Evaluation set and runner | F13 | ai-services | P0 | 003, 012 | 01/12 | todo |
| SHP-020 | Manage data (tables, batches, delete) | F06 | all | P0 | 007, 015 | 02/12 | todo |
| SHP-021 | Demo-flow end-to-end test and hardening | — | all | P0 | 011, 013, 014, 016, 018 | 02/12 | todo |
| SHP-022 | Conversation history | F11 | frontend, backend | P1 | 013 | 02/12 | todo |
| SHP-023 | Recommendation feedback | F12 | ai-services, frontend | P1 | 018 | 02/12 | todo |

Each task file is created from the template when its work starts (`todo` → `in_progress`).
