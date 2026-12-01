# SHP-011: Demo workspace (clone sample, demo login)

| Field | Value |
|---|---|
| Status | in_review |
| Priority | P0 |
| Feature | F02 (`specs/features.md`) |
| Area | ai-services, backend |
| Owner | B (taken over from A on 01/12) |
| Depends on | SHP-003, SHP-004, SHP-007, SHP-009 |
| Branch | feat/SHP-011-demo-workspace |

## Goal
"Dùng thử ngay" and the fixed demo account open a temporary workspace with the sample data in < 10 s; "Dùng dữ liệu mẫu" fills an empty owner workspace.

## Scope
**In:**
- ai-services: `workspace/sample.py`, `POST /internal/v1/workspaces/{id}/clone-sample` (201, 409 `WORKSPACE_NOT_EMPTY`), `scripts/build_sample_workspace.py` (imports `data/sample` through the real pipeline with the owner's answers from `manifest.json`: `roles`, `notSales`, `rules`) → `{DATA_ROOT}/sample/warehouse.duckdb`.
- backend: `POST /api/v1/auth/demo` (new demo user + temporary "Shop mẫu" workspace, 7 days), fixed demo account via `DEMO_EMAIL` / `DEMO_PASSWORD` (a new temporary workspace on each sign-in), `POST /api/v1/workspace/sample-data`; migrations serialized with an advisory lock.
**Out:** deleting expired temporary workspaces (ops job), the deploy step that runs the build script (SHP-002).

## Decisions
- No schema change: demo users are stored with an internal address `demo-<uuid>@demo.invalid` and a random password; the API returns `email: null` for role `demo` (contract).
- The sample workspace is built once by the import pipeline, so catalog, rules and views are the same as for an uploaded workspace; cloning is a file copy.

## Acceptance criteria
- [x] ai-services: clone < 5 s and the overview has numbers at once; 409 on a second clone; 500 without a built sample; 401 without token.
- [x] backend: demo sign-in 201 with `email: null`, temporary workspace expiring in 7 days, `GET /me` equal; one workspace per click; fixed demo account; rollback when cloning fails; sample-data 201 / 409 / 401.
- [x] The sample workspace built from `data/sample` matches `expected.json`.

## Log
- 2026-12-01: created; owner changed from A to B. ai-services and backend implemented.
- Deploy (SHP-002): run `cd ai-services && uv run python scripts/build_sample_workspace.py` once with the production `DATA_ROOT`; set `DEMO_EMAIL` / `DEMO_PASSWORD` to enable the fixed demo account.
- 2026-12-01: sample workspace built from `data/sample` (286.123 + 4.928 rows, 13 min, 120 MB). Clone 0,07 s; first overview 1,2 s. Store 08/2026 equals `expected.json` (315.329.500đ, 5.523 orders); revenue 08/2026 417.511.000đ vs 421.295.000đ and all-time 5.723.433.000đ vs 5.728.857.000đ because of the SHP-007 in-batch overwrite (66 online rows); product names are not merged until SHP-015. Rebuild the sample once both land.
- 2026-12-01: after the SHP-006/007 fixes the sample workspace (286.123 + 4.994 rows, 12 product groups, ~6 min to build) equals `expected.json` with 0 differences (every month, channel, product, total revenue, orders, units, gross profit, customers); overview 08/2026: 421.295.000đ +17,0%, 5.523 +12,8%, 76.280đ +3,7%, 10.470 +12,3%, channels 74,8 / 14,7 / 10,4%, as in `DESIGN.md`.
