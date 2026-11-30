# Events

Source of truth for asynchronous work: background jobs, the events that trigger them, and scheduled jobs. HTTP interfaces are in [openapi.yaml](openapi.yaml).

## Transport

- Events are **in-process inside `ai-services/`**: a function call that enqueues a background task (FastAPI background tasks or an in-process queue). There is **no message broker** in the MVP.
- `backend/` never receives events. It learns about progress only by **polling** HTTP endpoints (`GET /api/v1/imports/{batchId}` every 2 s).
- All handlers are **idempotent** and keyed by `workspaceId`. Handlers for the same workspace run **one at a time** (per-workspace lock); different workspaces run in parallel.
- A handler failure is logged (no user data in logs) and never changes data partially. Each handler runs in a transaction.

## Envelope

Every event has these fields, plus its own payload:

| Field | Type | Meaning |
|---|---|---|
| `type` | string | Event name below |
| `eventId` | UUID | Unique per event; used for deduplication |
| `workspaceId` | string | Owning workspace |
| `occurredAt` | ISO 8601 timestamp | `Asia/Ho_Chi_Minh` |

## Events

| Event | Emitted when | Payload | Handlers |
|---|---|---|---|
| `ImportReceived` | `POST /imports` accepted at least one file | `batchId` | **ParseImport** |
| `ImportParsed` | ParseImport finished | `batchId`, `requiresConfirmation: boolean` (true when a table needs confirmation or a data question is open) | If `false` → **CommitImport**. If `true` → set status `needs_confirmation` and wait |
| `ImportConfirmed` | `POST /imports/{batchId}/confirm` accepted with no new questions | `batchId` | **CommitImport** |
| `ImportCompleted` | CommitImport finished | `batchId`, `tableIds[]` | **RefreshCatalog** → **SuggestProductGroups** → **RecomputeRecommendations** |
| `ImportFailed` | Any import step failed | `batchId`, `reason` (Vietnamese) | none (status `failed`) |
| `ImportDeleted` | `DELETE /imports/{batchId}` | `batchId`, `tableIds[]` | **RefreshCatalog** → **RecomputeRecommendations** |
| `ProductGroupsChanged` | Group accepted, or confirmed group undone | `groupIds[]` | **RecomputeRecommendations** |
| `RulesChanged` | `PATCH` or `DELETE /rules/{ruleId}` | `ruleIds[]` | **RefreshCatalog** → **RecomputeRecommendations** (rules acting on views take effect; others wait for the next import, `specs/domains.md` §4.1) |
| `WorkspaceCloned` | `clone-sample` finished | none | none (sample workspace already holds computed recommendations) |

## Handlers

| Handler | Does | Batch status during / after |
|---|---|---|
| **ParseImport** | Reads files, rejects invalid ones, detects tables, column types and roles, reuses mappings by column-set fingerprint, finds `appendToTableId`, detects data questions not covered by workspace rules (`specs/domains.md` §3–4.1) | `processing` → `needs_confirmation` or `committing` |
| **CommitImport** | Normalizes values, deduplicates, writes rows, builds `ImportReport` | `committing` → `completed` (emits `ImportCompleted`) or `failed` (writes nothing) |
| **RefreshCatalog** | Updates table descriptions, row counts, date ranges, detected relationships | unchanged |
| **SuggestProductGroups** | Creates `suggested` groups for new product names; auto-merges names already in `confirmed` groups; never re-suggests `rejected` groups (`specs/domains.md` §5) | unchanged |
| **RecomputeRecommendations** | Recomputes signals and recommendations for all horizons (`specs/domains.md` §9); keeps `not_relevant` feedback while the signal is unchanged | unchanged |

`ImportBatch.status` is `completed` only after **CommitImport** succeeds. Catalog, product groups and recommendations may refresh up to a few seconds later. The overview and recommendations endpoints always serve the last fully computed state, never a half-updated one.

## Scheduled jobs

| Job | Schedule | Does |
|---|---|---|
| **ExpireDemoWorkspaces** | Every hour (in `backend/`) | Deletes demo users whose workspace has had no activity for 7 days; calls internal `DELETE /internal/v1/workspaces/{workspaceId}` |
| **CleanStagedFiles** | Every hour (in `ai-services/`) | Deletes staged data of batches left in `needs_confirmation` for more than 24 h and marks them `failed` ("Đã hết hạn xác nhận", confirmation expired) |

"Activity" means any authenticated request by the workspace's user.
