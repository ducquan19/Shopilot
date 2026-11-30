# SHP-019: Evaluation set and runner

| Field | Value |
|---|---|
| Status | done |
| Priority | P0 |
| Feature | F13 (`specs/features.md`) |
| Area | ai-services |
| Owner | B |
| Depends on | SHP-003, SHP-012 |
| Branch | feat/SHP-019-eval-set |

## Goal
One command measures how often the chatbot answers the sample workspace correctly, per category, with timings, and saves the result for the slides.

## Scope
**In:**
- `eval/build_questions.py` → `eval/questions.json` (committed): 65 questions in the 8 categories of `specs/domains.md` §10, each with `now`/anchor, expected kind, period(s) and numbers. Expected answers are computed from the sample files with the ground-truth loaders of `scripts/build_expected.py` (plain Python, no SQL, no views), independent of the pipeline.
- `eval/scoring.py`: correct = expected kind, right period(s), every expected number within 0.1 % or 1đ of a number in the text or table (percentages at display precision), top item when ranking; no-data questions = not found.
- `eval/run.py` (`uv run python -m eval.run [--only …] [--category …]`): real model calls, follow-up chains with history, prints overall and per-category accuracy, wrong answers, average and p90 time; saves `eval/results/latest.json`, a timestamped copy and `docs/evaluation-report.md`.

**Out:** building the sample workspace through the import pipeline (SHP-011); `scripts/build_eval_warehouse.py` stands in.

## References
- Specs: `specs/domains.md` §10, `specs/features.md` F13 · ADR-0004 (eval rules), ADR-0005

## Acceptance criteria
- [x] ≥ 50 questions with anchor, expected number, period and category; stored in the repo.
- [x] One command runs the set and prints overall accuracy, accuracy per category, wrong answers and average time.
- [x] The last run is saved (`eval/results/latest.json`, `docs/evaluation-report.md`).
- [x] Scoring rules have unit tests (`tests/eval/test_scoring.py`); no real model call outside the runner.

## Test plan
- Unit: `tests/eval/test_scoring.py`.
- Manual: `uv run python -m scripts.build_eval_warehouse && uv run python -m eval.run`.

## Log
- 2026-11-30: created.
- 2026-11-30: first full run 98.5 % (64/65), p90 8.6 s. Only miss M06 "Doanh thu Hồng trà sữa (M) năm nay?": the plan said `not_found` because the product was not among the 5 catalog samples. Fixed `prompts/qa_plan.v1.md` (sample names are not a reason for `not_found`; filter and let code check).
- 2026-11-30: after the fix, multi-filter 7/7; full run 93.8 % (61/65), p90 9.57 s, all 4 misses were system errors (OpenAI timeouts / failures in a burst, L03–L06); rerun of those 4: 4/4 correct. No wrong number in either run. The runner now reports `systemErrors` separately (still counted as wrong).
- 2026-11-30: merged (PR #22); done.
