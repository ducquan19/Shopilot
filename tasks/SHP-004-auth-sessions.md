# SHP-004: Auth and sessions (API)

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F01 |
| Area | backend |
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

## Test plan
- Integration (backend, real Postgres, ai-services mocked): each endpoint success and every error; expired session; logout; signup rollback when ai-services fails; contract validation of responses.
- Unit: password hashing helpers, cookie options per environment.
- Manual: `curl` signup → me → logout → me (401).

## Log
- 2026-11-29: created; owner A (Backend & Deploy).
- 2026-11-29: clarified signup rollback failure as `500 INTERNAL_ERROR` in the OpenAPI contract and acceptance criteria before implementation; migration creation authorized, implementation not yet started.
- 2026-11-29: implemented auth/session APIs, Drizzle migration, session-backed data proxy, Postgres integration tests and local migration instructions; backend checks pass.
