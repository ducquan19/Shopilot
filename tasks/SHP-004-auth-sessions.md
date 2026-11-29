# SHP-004: Auth and sessions (API)

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F01 |
| Area | backend, ai-services |
| Owner | A |
| Depends on | SHP-001 |
| Branch | feat/SHP-004-auth-sessions |

## Goal
Owners can sign up, sign in and sign out through the API, and every `/api/v1` endpoint knows the current user and workspace. The pages are SHP-025.

## Scope
**In:**
- Postgres tables via Drizzle migration: `users` (id, email unique, password_hash, role `owner|demo`, created_at), `sessions` (id, token_hash, user_id, expires_at, last_seen_at), `workspaces` (id, user_id unique, name, is_temporary, expires_at, created_at).
- `POST /api/v1/auth/signup`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/me` exactly as in `contracts/openapi.yaml`.
- Passwords hashed with argon2; session token = 32 random bytes, stored hashed; cookie `shopilot_session` `HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/`, max age 7 days; `last_seen_at` updated at most once per minute.
- `requireSession` hook returning `{ userId, workspaceId, role }`; 401 `UNAUTHORIZED` otherwise.
- On signup: create the workspace (name = email local part) and call internal `PUT /internal/v1/workspaces/{workspaceId}`; if that call fails, roll back the user and return `INTERNAL_ERROR`.
- In `ai-services`, implement the contract's authenticated `PUT /internal/v1/workspaces/{workspaceId}` to create `/data/workspaces/<workspaceId>/warehouse.duckdb`; repeated calls must preserve existing workspace data.
- In `ai-services`, implement an authenticated workspace-status endpoint used by `GET /api/v1/me` to report `isEmpty` from actual user base tables in DuckDB's `main` schema without implementing the separate F06 table-list API.

**Out:** sign-in and sign-up pages (SHP-025); "Dùng thử ngay" and demo accounts (SHP-011); password reset, email verification (out of MVP); `DELETE /api/v1/workspace` (SHP-020).

## References
- `specs/features.md` F01 · `specs/user-roles.md` · `contracts/openapi.yaml` (auth, me) · ADR-0002 (backend stack)

## Acceptance criteria
- [x] All F01 acceptance criteria in `specs/features.md` pass.
- [x] Error codes and messages match the contract: `VALIDATION_ERROR`, `EMAIL_TAKEN`, `INVALID_CREDENTIALS` ("Email hoặc mật khẩu không đúng"), `UNAUTHORIZED`, and `INTERNAL_ERROR` when workspace initialization fails.
- [x] If the internal workspace initialization call fails during signup, all signup rows are rolled back and the API returns the contract's `500 INTERNAL_ERROR` response.
- [x] Logout invalidates the session server-side; the old cookie then gets 401.
- [x] A session older than 7 days gets 401.
- [x] No password or token appears in logs or API responses.
- [x] The internal workspace initialization endpoint requires `X-Internal-Token`, creates the per-workspace DuckDB store, and returns 204.
- [x] Repeating workspace initialization is idempotent and does not remove existing store data.
- [x] `GET /api/v1/me` reports workspace emptiness from actual user base tables in DuckDB's `main` schema, regardless of table name.
- [x] Logout accepts an empty JSON request body when a valid session cookie is present, clears the cookie, invalidates the session, and makes the next `/me` request unauthorized.

## Test plan
- Integration (backend, real Postgres, ai-services mocked): each endpoint success and every error; expired session; logout; signup rollback when ai-services fails; contract validation of responses.
- Integration (ai-services): internal auth for workspace initialization, DuckDB file creation, and idempotency using a temporary data root.
- Integration (ai-services): workspace status requires internal auth, ignores metadata in `meta` and views in `main`, and detects a user table whose name does not use the documented `t_<tableId>` prefix.
- Integration (backend): exercise signup → `/me` → logout with an empty JSON body → `/me` (401), checking cookie clearing and server-side invalidation.
- Unit: password hashing helpers, cookie options per environment.
- Manual: `curl` signup → me → logout → me (401).

## Log
- 2026-11-29: created; owner A (Backend & Deploy).
- 2026-11-29: clarified signup rollback failure as `500 INTERNAL_ERROR` in the OpenAPI contract and acceptance criteria before implementation; migration creation authorized, implementation not yet started.
- 2026-11-29: implemented auth/session APIs, Drizzle migration, session-backed data proxy, Postgres integration tests and local migration instructions; backend checks pass.
- 2026-11-29: reopened to include the contract-defined ai-services workspace initialization endpoint after live signup exposed that it was missing.
- 2026-11-29: implemented and tested the authenticated, idempotent workspace initialization endpoint; ai-services pytest, Ruff and Pyright pass.
- 2026-11-29: fixed logout requests with empty JSON bodies and added authenticated DuckDB workspace status for `/me`; regression tests cover the complete session flow and actual `main`-schema base tables independent of naming.
