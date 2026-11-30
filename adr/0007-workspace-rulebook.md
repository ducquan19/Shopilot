---
id: ADR-0007
title: "Ask the user about shop-specific data conventions and keep the answers as a workspace rulebook"
status: accepted
date: 2026-11-30
deciders: [Quan]
supersedes: []
superseded_by: null
tags: [ai-services, data, import]
scope:
  - "ai-services/src/shopilot/importing/**"
  - "ai-services/src/shopilot/semantic/**"
  - "ai-services/src/shopilot/catalog/**"
  - "ai-services/src/shopilot/rules/**"
---

# ADR-0007: Ask the user about shop-specific data conventions and keep the answers as a workspace rulebook

## TL;DR
Every shop records data its own way: an extra 15,000đ on an order can be a delivery fee for one shop and a surcharge for another. Instead of guessing with global defaults, the import **detects these cases with fixed checks, asks the user a multiple-choice question**, and stores the answer as a typed `WorkspaceRule` in the workspace. Later imports apply the rule without asking again. This applies to the import pipeline and the semantic views.

## Context
- The product promises files "of any structure" (`specs/product-vision.md`). Different POS exports disagree on fees, status words, duplicates, date order and which tables are sales (`specs/domains.md` §4).
- A wrong global default produces wrong revenue **silently**, which breaks the core promise of verifiable numbers (§8).
- F04 already asks the user to confirm column roles and remembers them by column-set fingerprint. F05 already remembers product-merge decisions. A rulebook generalizes that pattern.
- ADR-0005 forbids the LLM from writing formulas, `status` filters or dates, so rules cannot be free text for an LLM to interpret.
- ADR-0006 decision 5 says non-sales tables stay reference unless the user assigns sales roles in F04. This ADR adds a more direct path: the `table_purpose` question.

## Decision
1. **Closed set of rule types:** `order_amount_gap`, `unknown_status`, `table_purpose`, `duplicate_rows`, `date_order`. For each one, `specs/domains.md` §4.1 defines when it is asked, its key, its options and its effect. Adding a type means changing that spec, the contract enum and this ADR's code. It is never done at runtime.
2. **Detection in code.** ParseImport runs one deterministic detector per type over the staged tables and detected roles. A finding whose key already has a rule is applied instead of asked.
3. **Questions in F04.** Open questions are returned in `ImportBatch.questions` and must all be answered in `POST /imports/{batchId}/confirm` before commit. If the confirmed roles produce new findings, the batch stays `needs_confirmation`.
4. **Storage.** Rules live in the workspace DuckDB file, table `meta.workspace_rules` (`id`, `type`, `key`, `option`, `subject`, `created_at`, `updated_at`, `source_batch_id`, `source_file_name`). There is one rule per (`type`, `key`).
5. **Application points.** `unknown_status`, `duplicate_rows` and `date_order` are applied by CommitImport while rows are written. `order_amount_gap` and `table_purpose` are applied by `semantic/` when it builds `v_orders`/`v_tx` and the table kinds, so editing them takes effect at once (`RulesChanged`).
6. **Traceability.** The answer pipeline records which rules touched the rows it read and returns them in `Trace.rules` (F08).

All paths below are relative to `ai-services/src/shopilot/`.

### Implementation rules
- **MUST**: Detectors and rule application live in `rules/` (detectors, store, apply helpers). `importing/` and `semantic/` call into it. Nothing else reads `meta.workspace_rules`.
- **MUST**: Question prompts and option labels come from the templates in `rules/templates.py`, worded exactly as `specs/domains.md` §4.1. The LLM is never used to word, choose or apply a rule.
- **MUST**: Every detector is covered by a table-driven test per row of the §4.1 table: detected, not detected, already covered by a rule.
- **MUST**: A batch with an unanswered question is never committed, and `confirm` without every answer returns `400 MISSING_ANSWER`.
- **MUST NOT**: Let a rule change a metric definition in `semantic/metrics.py`. Rules only change which rows and amounts reach the views.
- **MUST NOT**: Log rule examples or values. They are user data.
- **SHOULD**: Show at most 5 example rows per question and at most 3 `order_amount_gap` questions per order table.

### Code examples
✅ Do:
```python
findings = detect_all(staged_tables, roles, catalog)          # rules/detect.py
open_questions = [f.to_question() for f in findings if not store.has(f.type, f.key)]
```

❌ Don't:
```python
# free-text rule interpreted by the LLM → unverifiable numbers, breaks ADR-0005
rule = "phí ship không tính doanh thu"
sql = llm.write_sql(question, extra_instructions=rule)
```

## Alternatives considered
| Option | Why rejected |
|---|---|
| Global defaults in the spec (for example "fees count as revenue") | Wrong for some shops, and wrong silently |
| Free-text rules applied by the LLM | Violates ADR-0005; numbers no longer reproducible |
| Ask only after commit, from the chatbot | Numbers would already be wrong in Overview and Recommendations |
| Keep raw values and re-normalize all rows on every rule change | Needs the staged files, which are deleted after commit; too much work before the deadline. Revisit later |

## Consequences
- **Positive**: Shop-specific conventions are handled correctly and visibly, and are asked only once per workspace. The demo works without questions because the rules are pre-answered.
- **Negative**: Imports have one more step for new shops. Rules applied at write time only affect later imports, so fixing old data means deleting and re-importing the batch. Each type needs its own detector and tests.
- **Follow-up**: SHP-033 (ai-services rulebook and detectors), SHP-034 (questions in F04 and the "Quy tắc dữ liệu" tab in F06), SHP-011 (pre-answered rules in the demo workspace).

## Verification
- `cd ai-services && uv run pytest tests/rules` covers each §4.1 row.
- `cd ai-services && uv run pytest tests/api/test_imports.py -k answer`: confirm without answers → `400 MISSING_ANSWER`; with answers → rules stored; a second import of the same files → no questions.
- `grep -rn "workspace_rules" ai-services/src | grep -v shopilot/rules/` returns nothing.

## Exceptions & escalation
- Ask a human before: adding a rule type, letting a rule act on metric definitions, or applying rules retroactively to committed rows.

## Revisit when
- Users answer more than 5 questions on a typical first import, or ask for a rule type outside the list.

## References
- `specs/domains.md` §4, §4.1, §6 · `specs/features.md` F04, F06, F08 · `contracts/openapi.yaml` (`DataQuestion`, `WorkspaceRule`, `/rules`) · `contracts/events.md` (`RulesChanged`) · ADR-0005 · ADR-0006

## Changelog
- 2026-11-30: Proposed by Quan
- 2026-11-30: Accepted by Quan
