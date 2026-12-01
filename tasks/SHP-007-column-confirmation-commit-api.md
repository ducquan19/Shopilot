# SHP-007: Column confirmation and import commit API

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F03–F04 (`specs/features.md`) |
| Area | ai-services |
| Owner | A |
| Depends on | SHP-005, SHP-006 |
| Branch | feat/SHP-007-column-confirmation-commit-api |

## Goal
Expose the import flow through the ai-services internal API and process batches asynchronously from upload through parsing, optional column confirmation, and an atomic commit. The public API continues to be mirrored by the existing backend data proxy.

## Scope
**In:**
- Implement the ai-services routes corresponding to the data-contract paths `POST /api/v1/imports`, `GET /api/v1/imports/{batchId}`, and `POST /api/v1/imports/{batchId}/confirm`, under the internal workspace prefix required by `contracts/openapi.yaml`'s mirroring rule.
- Accept streamed files and source names, enforce the request-level no-files/10-files rules, and return `413 WORKSPACE_ROW_LIMIT` only if the workspace has no row capacity before request processing begins. Otherwise apply the 500,000-row workspace quota in request order: reject an entire file that would exceed the remaining quota, continue checking later files, and report each rejection in its `ImportFile`; if every file is rejected, return a failed batch. Stage uploads under `/data/workspaces/<workspaceId>/staged/<batchId>/` and return contract-shaped `ImportBatch` responses. Use SHP-005 for file validation/reading and SHP-006 for role detection and staged metadata.
- Implement the in-process `ImportReceived` → `ParseImport` → `ImportParsed` flow. Reject invalid files individually while processing valid files; if all files are rejected, set the batch to `failed` with a Vietnamese reason. Select `needs_confirmation` or `committing` from the staged tables and mapping-reuse results.
- Implement confirmation validation and `ImportConfirmed`: accept only batches in `needs_confirmation`, require every table with `requiresConfirmation = true`, allow omitted non-pending tables to keep detected roles, and reject duplicate roles within a table using the contract error codes.
- Implement `CommitImport` using normalized `RawTable` rows and confirmed/detected roles. Apply domains §4 import semantics: source/channel fallback, same-column-set append, record-id/product overwrite or full-row dedup where there is no record ID, and row provenance by batch and source file.
- Commit all rows for a batch atomically: on any commit failure write no rows, set status `failed`, and emit `ImportFailed`; on success create the `ImportReport` required by the contract and emit `ImportCompleted`.
- Maintain batch states and polling behavior exactly as specified by `ImportStatus` and `contracts/events.md`. Keep handlers idempotent and serialize writes per workspace using the existing workspace lock.
- Clean staged files after commit/failure as appropriate and implement the `CleanStagedFiles` scheduled job for batches left in `needs_confirmation` for more than 24 hours, marking them failed with the event contract's Vietnamese expiry reason.
- Validate internal authentication and workspace scope according to the internal API contract; workspace identity comes from the internal path, not uploaded content.

**Out:** backend proxy changes (SHP-027), file readers/normalization (SHP-005), role detection/staged metadata generation (SHP-006), batch deletion and data-management endpoints (SHP-020), catalog refresh, product grouping, recommendations, UI, schema changes outside the existing workspace DuckDB metadata design, and changes to contracts/business rules.

## Decisions
- **Workspace row quota:** `413 WORKSPACE_ROW_LIMIT` is returned only when the workspace has no row capacity before request processing starts. Otherwise, process files in request order against committed workspace rows plus rows from earlier accepted files in this request; reject a whole file that would exceed the remaining quota, do not truncate it, and continue with later files. Report these as per-file rejections; if all files are rejected, the batch ends as `failed`. This is aligned with SHP-005 and the OpenAPI contract.
- SHP-006 settles the server confidence threshold at 0.90 and `TableKind` classification against `specs/domains.md` §§2 and 4. SHP-007 must pass available table-purpose answers and cross-table relationship inputs through to that classification; it must not invent replacements.

## References
- Specs: `specs/features.md` F03–F04; `specs/domains.md` §3–4
- Contracts: import paths and `ImportBatch`, `ImportFile`, `StagedTable`, `ConfirmImportRequest`, `ImportReport`, `ImportStatus` in `contracts/openapi.yaml`; `ImportReceived`, `ImportParsed`, `ImportConfirmed`, `ImportCompleted`, `ImportFailed`, `ParseImport`, `CommitImport`, and `CleanStagedFiles` in `contracts/events.md`
- Architecture: `docs/architecture.md` §3–5 (workspace staging, import flow, ai-services modules)
- ADRs: ADR-0001 and ADR-0003 are proposed; ADR-0002 is accepted for the service stack. Follow the contract and existing workspace lock/storage patterns.

## Acceptance criteria
- [x] Upload accepts 1–10 files and source names as defined by the contract; returns `202` with a `processing` batch, and reports each invalid file individually while valid files continue.
- [x] No files and too many files return the contract's `400` errors; `413 WORKSPACE_ROW_LIMIT` is returned only when the workspace has no row capacity before request processing begins. Otherwise, whole files that exceed the remaining quota are rejected individually in request order while later files continue; if every file is rejected, the batch ends as `failed`.
- [x] Parsing uses SHP-005 and SHP-006 outputs, stores staged data in the workspace-specific staging directory, reuses confirmed mappings by the agreed column-set fingerprint, and sets `appendToTableId` for a matching table.
- [x] Batch polling returns contract-valid states and staged tables. Batch transitions follow `processing → needs_confirmation → committing → completed`, or `processing → committing → completed` when confirmation is not required; failures end in `failed` with a safe Vietnamese message.
- [x] Confirmation is accepted only for `needs_confirmation`; missing required table confirmations and duplicate roles return the contract's `400` codes; invalid batch state returns `409`.
- [x] Tables omitted from confirmation retain detected roles, and every submitted role mapping is validated against the staged table and `SemanticRole` contract.
- [x] Commit applies the domains §4 append/dedup/status/source rules, records batch/source provenance, and reports rows added, overwritten, skipped with Vietnamese reasons, date range, and unmapped status values as defined by `ImportReport`.
- [x] Commit failure is atomic: no rows from the batch remain written. Successful commit marks the batch `completed` only after writing succeeds and emits the contract events.
- [x] Repeated event delivery or confirmation does not duplicate commits; workspace writes are serialized under the per-workspace lock.
- [x] Staged data for a pending confirmation expires after 24 hours, is removed, and the batch becomes failed with the event contract's expiry message.
- [x] Every new/changed ai-services endpoint has integration coverage for success and each listed error, and responses validate against `contracts/openapi.yaml`. LLM calls remain mocked in tests.
- [x] No backend, frontend, public contract, event contract, or business-rule changes are made unless a required mismatch is reported and approved first.

## Test plan
- Unit: import state transitions, per-file rejection, request limits, confirmation completeness/duplicate-role validation, mapping reuse, append target selection, dedup/report semantics and idempotency.
- Integration: internal upload, poll, confirm, no-confirm auto-commit, per-file errors, all-files-rejected, row-limit 413 when quota is already exhausted, per-file quota rejection and continuation (including request-order accounting), invalid state, missing confirmation, duplicate role, atomic commit failure, successful report, workspace isolation, staged expiry and contract response validation.
- Manual: upload valid and invalid files together; poll until confirmation; confirm mappings; verify completion report and that a failed batch writes no rows.

## Log
- 2026-11-30: created from the task template; scope follows the import API and event contracts. SHP-020 retains batch deletion. SHP-006's threshold and classification decisions are now settled; implementation must pass through the required table-purpose and relationship context.
- 2026-11-30: implemented internal upload/poll/confirm routes, per-workspace locking and row reservations, staging and parse/commit handlers, rulebook questions and reuse, atomic writes/reports, and staged-file expiry. Added unit/integration coverage for quota order, all question types, confirmation errors, idempotency, provenance, overwrite/dedup, rollback and expiry. Updated architecture docs. Ruff, Pyright and all ai-services tests pass.
- 2026-12-01 (B): fix: rows with the same record_id + product inside one batch no longer overwrite each other (only earlier batches are overwritten, domains §4; 66 online rows of the sample were lost); commit reads existing keys once, deletes replaced keys in one statement and inserts in bulk (sample import: 13 min → 6 min including reading). Regression test `test_same_key_rows_of_one_batch_are_kept_and_a_later_batch_overwrites`.
