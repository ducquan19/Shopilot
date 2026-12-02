# SHP-038: Read dates, money, numbers and status in any common shop format

| Field | Value |
|---|---|
| Status | in review |
| Priority | P0 |
| Feature | F03, F04 (`specs/features.md`) |
| Area | ai-services, contracts, specs, frontend (mocks) |
| Owner | Tran Duc Quan |
| Depends on | SHP-033 |
| Branch | feat/SHP-038-robust-value-normalization |

## Goal
Shops export data in their own formats. A date such as "1 thg 6 2025" was not read: the column was stored as text and its rows silently lost their dates. Every column type must be read correctly, and any cell that still cannot be read must be visible to the user.

## Scope
**In:** `importing/normalize.py` (dates, money, numbers, status, text, column types), the `unparsed_values` question (`questions.py`, `commit.py`, `rules/templates.py`, F08 trace), `date_order` for every date column, `DataQuestionType` in the contract, rulebook mocks, `specs/domains.md` §4 and §4.1, ADR-0010.
**Out:** an LLM step in import, applying rules retroactively to committed rows, a new UI (questions render generically in F04).

## References
- `specs/domains.md` §4, §4.1 · ADR-0007 · ADR-0010 · Contract: `DataQuestionType`

## Acceptance criteria
- [x] Dates: Vietnamese month words ("1 thg 6 2025", "ngày 1 tháng 6 năm 2025"), English month names, any numeric separator, 2-digit years, weekday prefixes, times with AM/PM/SA/CH and "14h30", ISO with time zone (converted to Vietnam time), Excel serials also as text.
- [x] Money: "VNĐ", "đồng", space grouping, decimal comma/point, negatives in parentheses, "triệu", "nghìn", "ngàn", "củ", "tỷ".
- [x] Numbers keep decimals ("1,5" = 1.5), drop unit words ("3 cái"); leading-zero codes and phone numbers stay text.
- [x] Status matches regardless of case, accents and punctuation, with common marketplace/POS words.
- [x] Header hints decide a type only when ≥ 50% of the values agree ("Số ngày giao" is a number).
- [x] Unreadable cells in date/money/number columns raise `unparsed_values` (`blank` / `drop_rows`); the answer is applied before the table is created, so one bad cell no longer turns the column into text.
- [x] `date_order` applies to every date column with a rule.
- [x] Table-driven tests for every §4 form and the §4.1 row (detected, not detected, covered by a rule); integration tests for both answers and for a "thg" file.
- [x] Sample data: only change is that "Điện thoại" and "Mã số thuế" keep their leading zero (reference table, not in metrics).
- [x] `ai-services` ruff, pyright and pytest pass; `pnpm lint && pnpm typecheck` and frontend tests pass.

## Log
- 2026-12-02: Implemented. Backend integration tests need Postgres (`DATABASE_URL`) and were not run locally; the backend was not changed. The Q&A evaluation set was not run: Q&A, prompts, metrics and time resolution were not touched, and the sample data normalizes to the same dates, amounts, numbers and statuses as before.
