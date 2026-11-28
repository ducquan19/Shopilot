# SHP-032: Frontend scaffold and shared repo configs

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | — (foundation) |
| Area | frontend, repo root |
| Owner | B |
| Depends on | — |
| Branch | chore/SHP-032-frontend-scaffold |

## Goal
The repository root and `frontend/` are set up so frontend work (SHP-024 onward) can start immediately, without waiting for the backend and ai-services scaffold (SHP-001, owner A).

## Scope
**In (repo root, created once here; A only extends them in SHP-001):**
- `package.json` (pnpm, scripts `dev`, `lint`, `typecheck`, `test`, `gen:api` delegating to workspaces), `pnpm-workspace.yaml` listing `frontend`, `backend`, `packages/*`.
- Shared configs: `tsconfig.base.json` (strict), ESLint base config, Prettier config, `.editorconfig`, `.gitignore`, `.nvmrc` (Node 24).
- `packages/api-types/` with `pnpm gen:api` running `openapi-typescript` on `contracts/openapi.yaml` (TS only; A adds the Pydantic step in SHP-001).
- `.github/workflows/ci.yml` with a **frontend job** only (install, lint, typecheck, unit tests); A adds backend and ai-services jobs in SHP-001.

**In (`frontend/`):**
- Next.js (App Router) + React + TypeScript strict; Tailwind CSS v4; shadcn/ui initialized (no components added yet except `button` as a smoke test); Tremor; lucide-react; TanStack Query provider; `openapi-fetch` client in `lib/api.ts` using `packages/api-types`.
- Folder skeleton of ADR-0003 for `frontend/` (`app/(public)`, `app/(app)`, `features/`, `components/{ui,charts,shell}`, `lib/`, `styles/`, `mocks/`, `e2e/`), path alias `@/`.
- MSW set up in `frontend/src/mocks/` (browser worker enabled by `NEXT_PUBLIC_API_MOCKING=enabled`), with one sample handler for `GET /api/v1/me`.
- ESLint import-boundary rules for ADR-0003 (`app` → `features` → `components`/`lib`; no feature-to-feature imports; `components` never imports `features`).
- Vitest + Testing Library configured; Playwright installed with an empty config (no specs).
- Placeholder pages: `/` (public) and `/overview` (app), both rendering a heading only.

**Out:** `backend/`, `ai-services/`, `infra/`, `.env.example`, health endpoints, Python codegen, backend/ai-services CI jobs (all SHP-001, owner A); design tokens and components (SHP-024).

## References
- ADR-0002 (frontend stack), ADR-0003 (folder structure), ADR-0004 (Vitest, Playwright) · `AGENTS.md` → Commands, UI

## Acceptance criteria
- [x] `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test` pass at the root (backend workspace may be absent or empty at this point).
- [x] `pnpm --filter frontend dev` serves `/` and `/overview`.
- [x] `pnpm gen:api` generates `packages/api-types` and `lib/api.ts` compiles against it.
- [x] With `NEXT_PUBLIC_API_MOCKING=enabled`, `GET /api/v1/me` is answered by MSW.
- [x] A deliberate feature-to-feature import fails lint (then removed).
- [x] CI frontend job passes on the PR.
- [x] No library outside ADR-0002 is added (MSW, Testing Library, jsdom and shadcn/ui's own deps approved by B on 2026-11-29).

## Test plan
- Unit: one smoke test (Vitest + Testing Library) rendering the placeholder page.
- Manual: fresh clone → install → dev server → both pages load.

## Coordination with A
- Merge this task first. A then rebases SHP-001 on top and only **adds** `backend/`, `ai-services/`, `infra/`, CI jobs and the Python step of `gen:api`; changes to shared root configs go through a PR reviewed by B.

## Log
- 2026-11-29: created by splitting the frontend part out of SHP-001; owner B (AI & Frontend).
- 2026-11-29: scaffold implemented on `chore/SHP-032-frontend-scaffold`; local lint, typecheck, test, format and `next build` pass. Notes:
  - TypeScript pinned to `~5.9.3`: TS 7 is out but `typescript-eslint` and `openapi-typescript` only support TS < 6.1 / 5.x. ESLint pinned to 9.x because `eslint-config-next` plugins do not support ESLint 10 yet.
  - **Tremor not installed:** `@tremor/react` 3.x requires React 18 and Tailwind v3 (we use React 19 + Tailwind v4). Its current copy-paste components (Recharts-based) are to be decided in SHP-024; needs a human decision on whether `recharts` counts as "Tremor" under ADR-0002.
  - MSW (v3: option `onUnhandledFrame`) and Testing Library were added because this task requires them, although ADR-0002 does not list them.
  - Import boundaries use `import/no-restricted-paths` (already part of `eslint-config-next`), so no extra plugin was added; zones are built from the folders in `src/features/`.
  - `src/mocks/` is a new folder under `frontend/src/` not listed in ADR-0003 (required by this task and `tasks/README.md`).
  - Generated `packages/api-types/src/schema.ts` is committed; CI fails if it is out of date with `contracts/openapi.yaml`.
- 2026-11-29 B: approved the libraries outside ADR-0002 listed above and the `frontend/src/mocks/` folder. Proposed: install Tremor in SHP-024 as copy-paste components (Tremor Raw, built on `recharts`) instead of `@tremor/react`, which is unmaintained and needs React 18 + Tailwind v3.
- 2026-11-29 B: CI frontend job passed on the PR; status set to done.
