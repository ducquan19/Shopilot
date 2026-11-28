# SHP-005: File reading and value normalization

| Field | Value |
|---|---|
| Status | todo |
| Priority | P0 |
| Feature | F03 |
| Area | ai-services |
| Owner | A |
| Depends on | SHP-001 |
| Branch | feat/SHP-005-file-reading-normalization |

## Goal
ai-services can turn any accepted upload (xlsx, xls, csv, sql) into raw tables with typed, normalized values, and reject invalid files with a clear Vietnamese reason, as the first stage of the import pipeline.

## Scope
**In:**
- `importing/readers/`: `excel.py` (xlsx, xls via pandas + python-calamine; one table per non-empty sheet), `csv.py` (encoding detection UTF-8 / UTF-16 / Windows-1258 with charset-normalizer; delimiter `,` `;` tab), `sql.py` (parse with sqlglot; accept only `CREATE TABLE` and `INSERT`; transpile MySQL/PostgreSQL dumps to DuckDB; load into a temporary in-memory DuckDB opened through `db/connection.py`).
- `importing/normalize.py`: dates, money, text and status per `specs/domains.md` §4, applied per column given a detected type.
- `importing/limits.py`: per-file 20 MB, 10 files per batch, 500,000 rows per workspace (row count checked against the current total passed in).
- Output type `RawTable` (name, source file, sheet, columns with original names and inferred types, rows) used by SHP-006.
- Vietnamese rejection reasons for: wrong extension, file > 20 MB, unreadable or empty file, forbidden SQL statement.

**Out:** column role detection (SHP-006), writing to the workspace and dedup (SHP-007), HTTP endpoints and events (SHP-007/008).

## References
- `specs/domains.md` §4 · `contracts/openapi.yaml` `ImportFile` · ADR-0003 (module paths) · ADR-0004 (rule-table tests)

## Acceptance criteria
- [ ] Every rule row in `specs/domains.md` §4 has a parametrized test with an id referencing the spec (e.g. `4-money-1tr2`).
- [ ] Dates: `dd/mm/yyyy` default, `yyyy-mm-dd`, Excel serials, with/without time; an ambiguous column where any value has day > 12 is resolved correctly.
- [ ] Money: "289k", "1tr2", "1.200.000đ", "1,200,000 VND", "₫ 50.000" → integers; non-money text stays text.
- [ ] Status mapping to `completed | cancelled | returned | pending` for Vietnamese and English values from the sample files; unknown values reported back.
- [ ] A `.sql` file containing `DROP`, `UPDATE`, `ATTACH`, `COPY` or `SET` is rejected as a whole with "File SQL chỉ được chứa CREATE TABLE và INSERT".
- [ ] All four sample files from SHP-003 are read with correct types (if SHP-003 is not merged yet, use small fixtures with the same columns).
- [ ] A 20 MB CSV is read and normalized in < 30 s on the dev machine.

## Test plan
- Unit: parametrized normalization tables; reader tests with fixtures in `ai-services/tests/fixtures/files/` (xlsx multi-sheet, xls, csv UTF-16 with `;`, csv Windows-1258, sql MySQL dump, sql with forbidden statement, empty file).
- Performance: one generated 20 MB CSV test marked `slow`.

## Log
- 2026-11-29: created; owner A (Backend & Deploy).
