# SHP-005: File reading and value normalization

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F03 |
| Area | ai-services |
| Owner | A (Backend & Deploy; retains ownership of this ai-services task) |
| Depends on | SHP-001 |
| Branch | feat/SHP-005-file-reading-normalization |

## Goal
ai-services can turn any accepted upload (xlsx, xls, csv, sql) into raw tables with typed, normalized values, and reject invalid files with a clear Vietnamese reason, as the first stage of the import pipeline.

## Scope
**In:**
- `importing/readers/`: `excel.py` (xlsx, xls via pandas + python-calamine; one table per non-empty sheet), `csv.py` (encoding detection UTF-8 / UTF-16 / Windows-1258 with charset-normalizer; delimiter `,` `;` tab), `sql.py` (parse with sqlglot; accept only `CREATE TABLE` and `INSERT`; transpile MySQL/PostgreSQL dumps to DuckDB; load into a temporary in-memory DuckDB opened through `db/connection.py`).
- `importing/normalize.py`: dates, money, text and status per `specs/domains.md` §4, applied per column given a detected type.
- `importing/limits.py`: per-file 20 MB, 10 files per batch, 500,000 rows per workspace (readers receive the remaining workspace row quota and enforce it before materializing excess rows).
- Infer each column's type from the column as a whole. Normalize values that match the inferred type; preserve values that cannot be converted rather than coercing them into an incorrect value.
- For unrecognized status values, retain the original values and their occurrence counts in the output so the import report can list them. Per domains §4, these values still count as `completed`.
- If adding a file would take the workspace over 500,000 rows, reject that entire file; do not truncate it. Other files in the batch can still be processed.
- Output type `RawTable` (name, source file, sheet, columns with original names and inferred types, rows) used by SHP-006.
- Vietnamese rejection reasons for: wrong extension, file > 20 MB, unreadable or empty file, forbidden SQL statement.

**Out:** column role detection (SHP-006), writing to the workspace and dedup (SHP-007), HTTP endpoints and events (SHP-007/008).

## References
- `specs/domains.md` §4 · `contracts/openapi.yaml` `ImportFile` · ADR-0003 (module paths) · ADR-0004 (rule-table tests)

## Acceptance criteria
- [x] Every rule row in `specs/domains.md` §4 has a parametrized test with an id referencing the spec (e.g. `4-money-1tr2`).
- [x] Dates: `dd/mm/yyyy` default, `yyyy-mm-dd`, Excel serials, with/without time; an ambiguous column where any value has day > 12 is resolved correctly.
- [x] Money: "289k", "1tr2", "1.200.000đ", "1,200,000 VND", "₫ 50.000" → integers; non-money text stays text.
- [x] Status mapping to `completed | cancelled | returned | pending` for Vietnamese and English values from the sample files; unknown values reported back.
- [x] A `.sql` file containing `DROP`, `UPDATE`, `ATTACH`, `COPY` or `SET` is rejected as a whole with "File SQL chỉ được chứa CREATE TABLE và INSERT".
- [x] All four sample files from SHP-003 are read with correct types (if SHP-003 is not merged yet, use small fixtures with the same columns).
- [x] A 20 MB CSV is read and normalized in < 30 s on the dev machine; this is the reader/normalization budget within F03's < 60 s end-to-end file-processing target.

## Test plan
- Unit: parametrized normalization tables; reader tests with fixtures in `ai-services/tests/fixtures/files/` (xlsx multi-sheet, xls, csv UTF-16 with `;`, csv Windows-1258, sql MySQL dump, sql with forbidden statement, empty file).
- Performance: one generated 20 MB CSV test marked `slow`.

## Log
- 2026-11-29: created; owner A (Backend & Deploy).
- 2026-11-30: confirmed with the team: retain A as owner; infer types per whole column; report unrecognized status values with occurrence counts; reject an over-limit file whole; keep the < 30 s reader/normalization budget within F03's < 60 s end-to-end target.
- 2026-11-30: implemented; all 70 ai-services tests pass, lint/format/typecheck pass, and the 20 MB CSV reader/normalization test completed in 3.12 s.
- 2026-11-30: fixed row-limit enforcement to stop CSV reading at the first excess record, preflight Excel rows before pandas materialization, and reject oversized SQL input before DuckDB execution/fetch. Added early-rejection tests, including a 20 MB short-row CSV benchmark.
- 2026-11-30: follow-up validation: all 74 ai-services tests pass; Ruff, format check and Pyright pass. The 20 MB short-row rejection benchmark completed in 2.24 s; the normal 20 MB read/normalize benchmark completed in 2.14 s.
