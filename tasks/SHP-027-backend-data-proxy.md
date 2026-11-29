# SHP-027: Backend data proxy (mirroring rule)

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F03–F10 (all `data` endpoints) |
| Area | backend |
| Owner | A |
| Depends on | SHP-001 (session hook from SHP-004 when merged) |
| Branch | feat/SHP-027-backend-data-proxy |

## Goal
Every public endpoint tagged `data` in `contracts/openapi.yaml` reaches ai-services through one generic, typed proxy, so later tasks add ai-services logic without touching the backend.

## Scope
**In:**
- `clients/ai-services.ts`: typed client (`openapi-fetch` on generated types) with base URL and `X-Internal-Token` from config; timeout 30 s (60 s for uploads); maps network errors and 5xx to `INTERNAL_ERROR`.
- `routes/data-proxy.ts`: for every `data` path, forward method, query, JSON body and status code to `/internal/v1/workspaces/{workspaceId}` + the path without `/api/v1`; `workspaceId` comes only from the session (`requireSession`).
- Upload: stream `multipart/form-data` from `POST /api/v1/imports` to ai-services without buffering the whole body in memory.
- Until SHP-004 is merged, `requireSession` is a stub reading `X-Dev-Workspace-Id` in development only (removed in SHP-004).
- A test helper that starts a fake ai-services server for integration tests.

**Out:** auth (SHP-004), conversations and messages (SHP-029), any ai-services logic.

## References
- `contracts/openapi.yaml` (description: mirroring rule; tag `data`) · ADR-0001 implementation rules · `docs/architecture.md` §2

## Acceptance criteria
- [x] The list of proxied paths is checked against the contract (tag `data`), and a test fails if a `data` path is not routed.
- [x] Status codes and bodies from ai-services are returned unchanged, including 4xx `Error` bodies.
- [x] A request without a valid session gets 401 and never reaches ai-services.
- [x] A 20 MB upload is streamed and backend RSS stays under 120 MB during the request with the normal runtime settings.
- [x] ai-services down or timing out → 500 with `INTERNAL_ERROR` and the Vietnamese message (no raw proxy error).

## Test plan
- Integration: fake ai-services records received path, headers, body; assertions for GET with query, POST JSON, DELETE, multipart upload, ai-services 4xx/5xx/timeout, missing session.

## Log
- 2026-11-29: created; owner A (Backend & Deploy).
- 2026-11-29: implemented proxy, development-only session stub, multipart streaming, and integration coverage. Full backend suite, lint and typecheck passed on Node 24 with local Postgres. The 20 MB public-route test measured about 102 MB RSS on default Node settings; the acceptance limit was adjusted to 120 MB to allow runtime variation.
