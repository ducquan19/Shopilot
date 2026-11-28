---
id: ADR-0005
title: "Use a semantic layer and LLM query plans for the Q&A chatbot"
status: accepted
date: 2026-11-29
deciders: [Quan]
supersedes: []
superseded_by: null
tags: [ai-services, data, llm, security]
scope:
  - "ai-services/src/shopilot/semantic/**"
  - "ai-services/src/shopilot/qa/**"
  - "ai-services/src/shopilot/db/**"
  - "ai-services/src/shopilot/llm/**"
  - "ai-services/prompts/**"
---

# ADR-0005: Use a semantic layer and LLM query plans for the Q&A chatbot

## TL;DR
The LLM will not write free-form SQL against raw tables. It translates the question into a **JSON query plan**; code resolves the time period, builds SQL on the semantic views `v_tx`/`v_orders` (which embed the business rules), and runs it in a locked-down DuckDB. Reason: numbers must be exact and match the Overview page. Applies to the chatbot, Overview, and Recommendations.

## Context
- The chatbot (F07) is the core feature: target ≥ 90% accuracy, p90 < 10 s, numbers must match the Overview (F09).
- Letting the LLM apply business rules inside its own SQL is error-prone: order-level amounts get double-counted, the `status` filter is forgotten, the time anchor is wrong (`specs/domains.md` §4, §6, §7).
- Feature freeze is 2026-12-02; no time to fine-tune models or run GPUs.
- Assumption: most questions can be expressed as metric × period × group-by × filter × ranking × comparison.

## Decision
1. **Semantic layer:** keep the original tables; code generates the views `v_tx` (line level) and `v_orders` (order level) from column roles and product groups. Every metric is defined once in `semantic/metrics.py`.
2. **Query plan:** the LLM (Structured Outputs) returns `intent` (`metric_query` | `custom_sql` | `not_found` | `out_of_scope`), `metrics`, `time_expr`, `compare_time_expr`, `group_by`, `filters`, `sort`, `limit`. The previous plan is passed in to handle follow-up questions.
3. **Time:** `resolve_period(time_expr, anchor)` is computed in code; a period outside the data range is reported as such, never answered with 0.
4. **SQL:** `metric_query` → template; `custom_sql` → LLM-written SQL that may only read the views and catalog tables, with at most 1 repair attempt.
5. **Answer:** code formats numbers and picks the chart; the LLM writes the text; a checker verifies every number in the text against the query result.

All paths below are relative to `ai-services/src/shopilot/` (ADR-0003).

### Implementation rules
- **MUST**: Every metric comes from `semantic/metrics.py`; every query reads from `v_tx`/`v_orders`.
- **MUST**: Periods are computed only by `qa/time.py::resolve_period`.
- **MUST**: Q&A queries run through `db/sandbox.py`: `read_only`, `enable_external_access=false`, `lock_configuration=true`, 10 s timeout, max 1,000 rows.
- **MUST**: LLM SQL passes SQLGlot validation: a single statement, `SELECT`/`WITH` only, allowlisted tables only, no table functions, `ATTACH`, `COPY`, `SET`, `INSTALL`.
- **MUST NOT**: Let the LLM write revenue formulas, filter `status`, or compute dates.
- **MUST NOT**: Send the LLM more than the limits in `specs/domains.md` §8; log user data.
- **SHOULD**: At most 2 LLM calls per question (plan + answer text).

### Code examples
✅ Do:
```python
plan = llm.plan(question, catalog, previous=conv.last_plan)
period = resolve_period(plan.time_expr, anchor=catalog.max_event_date())
sql = compile_plan(plan, period, METRICS)          # template over v_tx / v_orders
rows = sandbox.run(validate(sql))
```

❌ Don't:
```python
# LLM applies rules and computes dates itself → double-counted amounts, wrong period; unlocked connection
sql = client.responses.create(model=MODEL, input=f"Today: {date.today()}\nRules: ...").output_text
duckdb.connect(db_path).execute(sql)
```

## Alternatives considered
| Option | Why rejected |
|---|---|
| Qwen + LoRA + vLLM | Can't meet the deadline; GPU operations too heavy |
| Free-form LLM SQL (initial proposal) | Business rules not guaranteed, numbers drift from Overview; kept as the `custom_sql` path |
| Force a fixed schema at ingestion | Contradicts `specs/domains.md` §1; blocks F04 |
| Put data in the prompt / code interpreter | Violates "no raw data to the LLM"; unstable numbers |
| Self-consistency voting | Costly; breaks the 10 s p90 |

## Consequences
- **Positive**: rules implemented once, consistent numbers; F08 and follow-ups get structured data for free; the LLM never touches the filesystem.
- **Negative**: templates must be written; questions outside templates are less reliable; dependency on the OpenAI API.
- **Follow-up**: add to `specs/domains.md` how order-level amounts are split across products and the definition of "best-selling"; build the F13 eval set early.

## Verification
- `cd ai-services && uv run pytest tests/qa/test_time.py` covers the time expressions in `specs/domains.md` §7.
- `cd ai-services && uv run pytest tests/db/test_sandbox.py` blocks `read_csv('/etc/passwd')`, `ATTACH`, `COPY`, `SET`, multiple statements.
- `cd ai-services && uv run python -m eval.run` reaches ≥ 90% accuracy, p90 < 10 s.
- `grep -rn "duckdb.connect" ai-services/src | grep -v shopilot/db/` returns nothing.

## Exceptions & escalation
- Ask a human before: changing a metric definition, adding an LLM call, widening the SQL allowlist, sending more data to the LLM.

## Revisit when
- Accuracy < 85%, or > 30% of questions fall into `custom_sql`, or p90 > 10 s.

## References
- `specs/domains.md` §4–8, §10 · `specs/features.md` F07–F09, F13 · ADR-0001 · ADR-0003 · ADR-0004

## Changelog
- 2026-11-29: Proposed by Quan as ADR-0001
- 2026-11-29: Renumbered to ADR-0005 after the foundation ADRs (0001–0004); `scope` and paths moved from `backend/app/` to `ai-services/src/shopilot/` per ADR-0001 and ADR-0003
