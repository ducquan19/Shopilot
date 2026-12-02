---
id: ADR-0010
title: "Parse cells with deterministic multi-format rules and ask about the cells they cannot read"
status: accepted
date: 2026-12-02
deciders: [Quan]
supersedes: []
superseded_by: null
tags: [ai-services, data, import]
scope:
  - "ai-services/src/shopilot/importing/**"
  - "ai-services/src/shopilot/rules/**"
---

# ADR-0010: Parse cells with deterministic multi-format rules and ask about the cells they cannot read

## TL;DR
Shops write dates, amounts and numbers in many ways ("1 thg 6 2025", "1,5 triệu", "3 cái"). The import reads them with **deterministic, table-driven parsers** in `importing/normalize.py` (`specs/domains.md` §4). A non-empty cell that still cannot be read triggers a new rulebook question, **`unparsed_values`**, so no cell is dropped or turned into text silently. This extends the closed list of rule types in ADR-0007 decision 1.

## Context
- Before this change the import read only `dd/mm/yyyy`, `yyyy-mm-dd` and Excel serials. One unreadable cell ("1 thg 6 2025") kept the cell as text, and `commit.py` then created the **whole column** as `VARCHAR`; the views `TRY_CAST` it, so those rows silently lost their date or amount. Revenue was wrong without any warning, which breaks `specs/domains.md` §8.
- Other columns had similar problems: header hints forced types ("Số ngày giao" read as dates), phone numbers lost their leading zero, number columns rounded "1,5" to 2, and `date_order` was applied only to the `event_time` column.
- ADR-0007 requires shop-specific choices to be asked through fixed questions, never guessed, and says new rule types need a spec change, a contract enum change and code.
- ADR-0005 keeps the LLM away from dates and amounts in answers. Parsing cells with the LLM would put unverifiable values into the warehouse.

## Decision
1. **Deterministic parsers.** Dates, money, numbers, status and text are parsed by the rules in `specs/domains.md` §4, implemented once in `importing/normalize.py`. Text is first normalized (NFC, invisible characters, no-break spaces, accents for matching) and then read by token rules (month words, weekday prefixes, time of day, separators), not by one regex per format.
2. **Header hints are checked against values.** A header decides a column type only when at least half of its non-empty values parse as that type.
3. **Column-wide day/month order.** All-numeric dates with any separator are used to prove the order of a column; if nothing proves it, `date_order` is asked (unchanged). The answered order applies to every date column with a rule, not only `event_time`.
4. **New rule type `unparsed_values`** (§4.1): key = column-set fingerprint + column name; options `blank` ("Để trống các ô này, vẫn giữ dòng") and `drop_rows` ("Bỏ các dòng có ô này"). It is detected by `importing/questions.py`, applied by `commit.py` **before** the table is created (so the column keeps its type), takes effect at the next import like `date_order`, and is listed in the F08 trace.
5. **Placeholders are empty.** `-`, `N/A`, `#N/A`, `null` and similar cells in parsed columns are empty, not unreadable.

### Implementation rules
- **MUST**: Every accepted form is a row of a table in `specs/domains.md` §4 and has a table-driven test in `tests/importing/test_normalize.py`.
- **MUST**: Parsing helpers live in `importing/normalize.py`; `questions.py` and `commit.py` call `is_unparsed` / `numeric_day_month` instead of their own regexes.
- **MUST**: A non-empty cell of a `date`, `money` or `number` column that does not parse either raises an `unparsed_values` question or is handled by an existing rule. It is never stored silently as text.
- **MUST NOT**: Use the LLM to parse, guess or repair cell values.
- **MUST NOT**: Collapse inner spaces of text values: near-duplicate names are product-merge suggestions (§5) the user confirms.
- **SHOULD**: Add a new form by adding a token rule and a test row, not a new special-case branch.

### Code examples
✅ Do:
```python
if is_unparsed(cell, column.inferred_type):   # importing/normalize.py
    unreadable.append(row)                      # → `unparsed_values` question
```

❌ Don't:
```python
# Silent fallback: the column becomes VARCHAR and the views drop the value.
value = parsed if parsed is not None else raw_text
```

## Alternatives considered
| Option | Why rejected |
|---|---|
| A date library such as `dateparser` | New dependency; guesses formats per cell (inconsistent inside a column); its Vietnamese coverage still misses "thg"; harder to test row by row |
| LLM fallback that returns a format pattern | Useful for truly unknown formats, but adds latency, cost and a non-deterministic step to import; revisit if `unparsed_values` questions become common |
| Drop unreadable cells and report the count | A silent default, against ADR-0007 ("no silent defaults") |
| Option "keep the column as text" | The views `TRY_CAST` text columns, so it would behave like `blank` while looking different; not a real choice |

## Consequences
- **Positive**: Common POS and marketplace exports import without questions; the rare cell that cannot be read is visible and decided once per column set. Phone numbers and codes keep their leading zeros.
- **Negative**: One more question type; the parser is larger and must be kept in sync with the spec tables. Rules still apply only to later imports (ADR-0007).
- **Follow-up**: SHP-038. If users report formats that still need questions, add rows to §4.

## Verification
- `cd ai-services && uv run pytest tests/importing tests/api/test_imports.py -k "unparsed or forms or inference or date_order"`
- `grep -rn "_SLASH_DATE\|/(\\\\d{1,2})/" ai-services/src/shopilot` returns nothing (no private date regex outside the shared helpers).

## Exceptions & escalation
- Ask a human before: adding an LLM step to import, changing the option set of `unparsed_values`, or applying it retroactively to committed rows.

## Revisit when
- More than 1 in 10 imports asks an `unparsed_values` question, or users report a format the rules miss.

## References
- `specs/domains.md` §4, §4.1, §8 · ADR-0005 · ADR-0007 · `contracts/openapi.yaml` (`DataQuestionType`)

## Changelog
- 2026-12-02: Proposed by Quan (SHP-038)
