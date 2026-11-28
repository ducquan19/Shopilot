---
id: ADR-0004
title: "Test rules as tables, mock the LLM, measure Q&A with an eval set"
status: accepted
date: 2026-11-29
deciders: [Quan]
supersedes: []
superseded_by: null
tags: [testing, quality, ci]
scope:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "backend/test/**"
  - "frontend/e2e/**"
  - "ai-services/tests/**"
  - "ai-services/eval/**"
  - ".github/workflows/**"
---

# ADR-0004: Test rules as tables, mock the LLM, measure Q&A with an eval set

## TL;DR
Deterministic code (business rules, SQL safety, APIs) is tested in CI with no network: rule tables from `specs/domains.md` become table-driven unit tests, endpoints get integration and contract tests, and LLM calls replay recorded fixtures. LLM quality is measured separately by the eval set (F13) with real calls. One Playwright test guards the main demo flow.

## Context
- The risk is wrong numbers, not missing UI polish: target ≥ 90% Q&A accuracy, numbers equal across chat and overview (`specs/features.md` F07, F09, F13).
- LLM output is non-deterministic and costs money; CI must be fast (< 10 min) and stable.
- Feature freeze 02/12/2026: tests must catch regressions in the demo flow first.

## Decision

| Level | Tool | Covers | Runs |
|---|---|---|---|
| Unit | Vitest (TS), pytest | Rule tables in `specs/domains.md` §4, §6, §7, §9 (one case per row), formatters, SQL validation, plan compiler | Every PR |
| Integration | Vitest + real Postgres (backend); pytest + FastAPI TestClient + temp DuckDB (ai-services) | Every endpoint: success and each documented error | Every PR |
| Contract | Responses validated against `contracts/openapi.yaml` (Ajv in TS, `jsonschema` in Python) inside integration tests | Payload shapes, enums, required fields | Every PR |
| Security | pytest | Sandbox and SQL validation reject `ATTACH`, `COPY`, `SET`, `INSTALL`, table functions (`read_csv('/etc/passwd')`), multiple statements; cross-workspace access | Every PR |
| E2E | Playwright against Docker Compose with `LLM_MODE=fixture` | Main demo flow (`specs/features.md`) and upload → confirm → overview | Merge to `main`, before deploy |
| Eval | `python -m eval.run` with real OpenAI calls on the sample workspace | Accuracy per category, p90 latency (F13) | Manually; required in PRs touching `qa/`, `semantic/`, `prompts/`; daily on 30/11–02/12 |

**LLM modes** (env `LLM_MODE`, read by `llm/client.py`): `live` (real calls), `fixture` (replay recorded responses keyed by prompt name, version and input hash; fail if missing), `record` (live + save fixtures). Unit, integration and E2E tests use `fixture`. Fixtures live in `ai-services/tests/fixtures/llm/`.

**Test data:** the sample dataset in `data/sample/` (shared with F02 and the eval set) plus small hand-made files for edge cases in `ai-services/tests/fixtures/files/`.

### Implementation rules
- **MUST**: each row of a rule table in `specs/domains.md` has at least one test case, written as a parametrized table (`pytest.mark.parametrize` / `test.each`) whose ids reference the spec section.
- **MUST**: every endpoint in `contracts/openapi.yaml` has an integration test for success and each listed error code, with response validation against the contract.
- **MUST**: tests never call the real OpenAI API except the eval runner; CI has no `OPENAI_API_KEY`.
- **MUST**: a PR touching `qa/`, `semantic/` or `prompts/` includes eval results before vs. after; accuracy must not drop.
- **MUST**: bug fixes include a failing test first; never delete or skip tests to go green.
- **MUST NOT**: depend on test order, wall-clock time or the network; time-dependent code takes `now` as a parameter.
- **SHOULD**: no global coverage threshold; coverage of rule tables, sandbox and endpoints is what reviewers check.

### Code examples
✅ Do:
```python
@pytest.mark.parametrize(("expr", "anchor", "start", "end"), [
    ("tháng vừa rồi", date(2026, 11, 15), date(2026, 10, 1), date(2026, 10, 31)),   # domains §7
    ("tháng 2",        date(2026, 11, 15), date(2026, 2, 1),  date(2026, 2, 28)),
], ids=["7-last-month", "7-feb-no-year"])
def test_resolve_period(expr, anchor, start, end):
    p = resolve_period(expr, anchor=anchor)
    assert (p.start, p.end) == (start, end)
```

❌ Don't:
```python
def test_answer():
    # real LLM call + today's date → flaky, costs money, fails next month
    assert "182" in pipeline.answer("Doanh thu tháng vừa rồi?", now=datetime.now()).text
```

## Alternatives considered
| Option | Why rejected |
|---|---|
| Real LLM calls in CI | Flaky, slow, costly, needs secrets in CI |
| Snapshot tests of answer text | Wording changes constantly; checks the wrong thing (numbers and periods matter) |
| Broad E2E suite | Slow and brittle for a 4-day build; one flow test gives most of the safety |
| Global coverage threshold (e.g. 80%) | Encourages low-value tests; rule-table coverage is the real target |

## Consequences
- **Positive**: fast, deterministic CI; business rules provably match the spec; LLM quality tracked with a number usable in the slides.
- **Negative**: fixtures must be re-recorded when prompts change; eval runs cost API credits.
- **Follow-up**: SHP-001 sets up Vitest, pytest, Playwright, CI with a Postgres service; SHP-019 builds the eval runner and results file; `docs/evaluation-report.md` is generated from the last eval run.

## Verification
- CI workflow runs lint, typecheck, unit, integration, contract and security tests on every PR in < 10 min.
- `grep -rn "OPENAI_API_KEY" .github/workflows` returns nothing.
- `ai-services/eval/results/latest.json` exists and shows ≥ 90% accuracy before submission.

## Exceptions & escalation
- Ask a human before: skipping a failing test, lowering the eval target, adding real LLM calls outside the eval runner.

## Revisit when
- CI exceeds 10 minutes, fixture maintenance takes more time than it saves, or eval and real-user accuracy diverge.

## References
- `specs/domains.md` §4–10 · `specs/features.md` F07–F09, F13 · ADR-0005 Verification · `AGENTS.md` Testing

## Changelog
- 2026-11-29: Proposed by Quan
