---
id: ADR-0009
title: "Add backtested time-series models to strategy recommendations"
status: accepted
date: 2026-12-02
deciders: [Tran Duc Quan]
supersedes: []
superseded_by: null
tags: [ai-services, recommendations, forecasting]
scope:
  - "ai-services/src/shopilot/signals/**"
  - "ai-services/src/shopilot/recommendations/**"
---

# ADR-0009: Add backtested time-series models to strategy recommendations

## TL;DR
Recommendations (F10) keep the 10 fixed-threshold rules and add five model-based signals from a time-series pipeline: EDA → feature engineering → five forecast models → rolling-origin backtest → conformal intervals. The models are pure numpy and run in `ai-services/signals/`. Each model card says which model or test produced it and how well it did in the backtest.

## Context
- Fixed thresholds (`specs/domains.md` §9) miss findings with no rule for them: anomalies against the expected level, statistically significant trends, calendar effects. They also say nothing about the coming weeks.
- On the sample workspace (19.5 months of daily data, 51 products), the MVP's flat average had 16.4% WAPE on the next 28 days. The selected Holt–Winters model had 9.8% (14.5% vs. 7.2% on 7 days).
- Constraints: numbers come only from query results or computations on them (§8); no LLM in recommendations; pyright strict; t3.medium (ADR-0008).

## Decision
1. `signals/pipeline.py::analyse` reads daily revenue through `semantic/metrics.py::metric_query` for the shop and up to 12 main products. It runs EDA (`eda.py`), builds features (`features.py`), compares 5 models (`models.py`) by rolling-origin backtest (`backtest.py`), and returns an `Analysis`.
2. `recommendations/model_signals.py` turns the `Analysis` into five signals (`revenue_forecast`, `demand_forecast`, `demand_anomaly`, `trend_shift`, `calendar_effect`) with the thresholds in `specs/domains.md` §9.
3. `Recommendation.method` (contract) carries a plain name and explanation for shop owners ("Cách tính"), and the model, test and scores in `details` ("Chi tiết kỹ thuật").
4. The analysis is cached per warehouse version and shared by the three horizons. If it fails, only the rule signals are shown.

### Implementation rules
- **MUST**: read data only through `metric_query`, on the sandbox connection.
- **MUST**: build forecast features only from data at or before the forecast origin (lags ≥ horizon). `test_features_do_not_look_past_the_horizon` guards this.
- **MUST**: select models by backtest score, never by in-sample fit. Every forecast signal states its backtest error.
- **MUST NOT**: put technical terms (MASE, WAPE, conformal, p-values…) in texts shop owners read by default; they go in `method.details`. `test_texts_for_shop_owners_have_no_technical_terms` guards this.
- **MUST**: keep the Vietnamese calendar (Tết dates, events) in `signals/calendar.py` only.
- **MUST NOT**: call an LLM, or let a model's output skip the §9 thresholds.
- **MUST NOT**: add untyped numeric libraries (e.g. statsmodels) that break pyright strict. Implement in numpy instead.
- **SHOULD**: keep a cold analysis of a workspace under 5 s on the sample data (it is about 2.6 s now).

## Alternatives considered
| Option | Why rejected |
|---|---|
| statsmodels / scikit-learn / LightGBM | No type stubs (pyright strict), larger image on t3.medium. A tree model also overfits 1–2 years of daily data per product. |
| LLM writes recommendations from tables | Breaks §8 (numbers only from queries) and cannot be validated. |
| Replace the rules with models | Rules are clear, tested and cover areas without time series (returns, channels, customers). |

## Consequences
- **Positive**: forecasts with honest intervals; findings that rules cannot express; a validation story (baselines vs. models) to present.
- **Negative**: about 2.6 s on the first request after an import; more code to maintain; the chatbot forecast (§9) still uses the old formula.
- **Follow-up**: align the chatbot forecast with the models; add an analysis report page (EDA charts, backtest table, feature weights); model per-channel series.

## Verification
- `cd ai-services && uv run pytest tests/signals tests/recommendations`
- `grep -rn "duckdb.connect\|openai" ai-services/src/shopilot/signals ai-services/src/shopilot/recommendations` returns nothing.

## Exceptions & escalation
- Ask a human before: changing the §9 thresholds, adding a dependency, or showing a model signal without its method.

## Revisit when
- The selected model's backtest WAPE on the sample is worse than the 28-day average, or a cold analysis takes over 5 s.

## References
- `specs/domains.md` §8, §9 · `contracts/openapi.yaml` → `Recommendation` · ADR-0005, ADR-0008
- Hyndman & Athanasopoulos, *Forecasting: Principles and Practice* (3rd ed.): backtesting, MASE, decomposition strength

## Changelog
- 2026-12-02: Proposed by Tran Duc Quan (SHP-037)
