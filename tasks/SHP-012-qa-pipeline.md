# SHP-012: Q&A pipeline (ADR-0005)

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F07 (`specs/features.md`) |
| Area | ai-services |
| Owner | B |
| Depends on | SHP-010 (SHP-009 for live workspaces) |
| Branch | feat/SHP-012-qa-pipeline |

## Goal
A Vietnamese question about the shop's data gets an exact, verifiable answer: text, chart or table, anchor date and follow-up suggestions, with numbers that come only from query results.

## Scope
**In:**
- `qa/plan.py`: `QueryPlan` for OpenAI Structured Outputs (intent, 1–3 metrics, time and comparison expressions, group-by, filters, sort, limit, forecast, `custom_sql`) and `validate_plan`.
- `prompts/qa_plan.v1.md`, `prompts/qa_answer.v1.md`; `llm/client.py` (the only OpenAI entry point: models from env, 20 s timeout, 1 retry, token usage logged) and `llm/prompts.py`.
- `qa/profile.py`: workspace summary for the LLM (data range, channels, ≤ 5 sample products and categories, available metrics; no customer values) and filter-value matching (case, accents, spacing, close spellings).
- `qa/execute.py`: plan → `metric_query` SQL per metric × period; anchor and periods from `qa/time.py` (plus `same_period_last_year`); partial-period alignment; differences and % change (§6); out-of-range → `no_data`; required roles → "chưa có dữ liệu …"; §6 notes (channels without cost, product revenue without order extras); §9 forecast; `custom_sql` path.
- `qa/sql_guard.py` (sqlglot: one SELECT/WITH over `v_tx` / `v_orders`, no table or file functions, `LIMIT 1001`) and `db/sandbox.py` (read-only, no external access, locked configuration, 10 s, ≤ 1,000 rows).
- `qa/answer_text.py`: answer wording by the fast model from pre-formatted facts; number check with one retry, then a fixed template.
- `qa/service.py` and `POST /internal/v1/workspaces/{workspaceId}/answers`: visual choice (line / bar / table), `Trace`, answer records for follow-ups. Never 5xx: failures are `kind = error`.
- `scripts/build_eval_warehouse.py`: sample workspace for the evaluation set until SHP-011 builds it through the import pipeline.

**Out:** catalog-backed table names, rules and source rows in the trace (SHP-014); evaluation set and runner (SHP-019); building `SemanticModel` from the catalog (SHP-009).

## References
- Specs: `specs/domains.md` §6–9, `specs/features.md` F07 · Contracts: `AnswerRequest`, `Answer`, `Visual`, `Trace`, `/internal/v1/workspaces/{workspaceId}/answers` · ADRs: ADR-0002, ADR-0005, ADR-0006

## Acceptance criteria
- [x] The five F07 "must answer" questions (including the follow-up "Thế còn quý trước?") give the right periods and numbers: tested with a scripted LLM on a fixture, and on the real sample they equal `data/sample/expected.json` (421.295.000đ; 199.205.500đ; +222.089.500đ / +111,5%; top 5 of Q3/2026 and Q2/2026).
- [x] Every number in the text is checked against the facts; one retry, then the template (tested).
- [x] Out-of-range periods are `no_data` with "Dữ liệu chỉ có từ … đến …", never 0; missing roles are `no_data`; unknown products and stock questions are `not_found`; unrelated questions are `out_of_scope`.
- [x] Unsafe SQL (file functions, ATTACH, COPY, SET, INSTALL, several statements, other tables) is rejected by the guard and by the sandbox; queries stop after 10 s.
- [x] The endpoint has integration tests, validates against the contract, and never answers 5xx.
- [x] Real models (`gpt-6.1-terra` plan, `gpt-6-luna` wording) on the real sample: 12/12 smoke questions right (the five F07 ones, "So với cùng kỳ năm ngoái?", weekday, channels without diacritics, gross profit, stock → `not_found`, forecast, product name variant), every text passed the number check on the first draft; 2,5–8,4 s per question (p90 ≈ 8 s on 12 questions). The full ≥ 50-question accuracy run is SHP-019.

## Test plan
- Unit/integration: `tests/qa/test_service.py`, `tests/qa/test_time.py`, `tests/db/test_sandbox.py`, `tests/api/test_answers.py` (LLM mocked with `tests/qa/fake_llm.py`).
- Manual: `uv run python -m scripts.build_eval_warehouse`, then ask the F07 questions with a valid `OPENAI_API_KEY`.

## Log
- 2026-11-30: added the `openai` dependency (approved). Added to `specs/domains.md`: "bán chạy" ranks by revenue and shows units sold; the out-of-scope reply text. Answer traces are JSON files next to the warehouse (`docs/architecture.md` §3).
- 2026-11-30: real-model run blocked by the expired OpenAI key; pipeline verified on the real sample with scripted plans.
- 2026-11-30: with the new key: 12/12 right, 5,5–11,6 s. Profile now cached per warehouse version (−0,6 s) and `qa_answer.v1` follow-up rules tightened (no repeats, no unsupported forecasts): 12/12 right, 2,5–8,4 s. No eval set yet (SHP-019) for a before/after accuracy figure.
- 2026-11-30: marked done by the owner. The ≥ 50-question accuracy run moves to SHP-019.
