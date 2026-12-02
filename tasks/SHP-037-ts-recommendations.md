# SHP-037: Time-series models for strategy recommendations

| Field | Value |
|---|---|
| Status | in review |
| Priority | P0 |
| Feature | F10 (`specs/features.md`) |
| Area | ai-services, contracts, frontend |
| Owner | Tran Duc Quan |
| Depends on | SHP-023 |
| Branch | feat/SHP-037-ts-recommendations |

## Goal
Recommendations explore the data like a forecasting study (EDA, feature engineering, several models, backtest) instead of fixed thresholds alone, and each model card shows how it was validated.

## Scope
**In:** `ai-services/src/shopilot/signals/` (calendar, EDA, features, models, backtest, pipeline), `recommendations/model_signals.py` and its use in `service.py`, `Recommendation.signal` + `Recommendation.method` in the contract, "Cách tính" on `recommendation-card`, the recommendations mock, `specs/domains.md` §9, ADR-0009.
**Out:** the chatbot forecast (Q&A keeps its §9 formula), an analysis report page, channel series.

## References
- `specs/domains.md` §9 · ADR-0009 · Contract: `Recommendation`

## Acceptance criteria
- [x] Pipeline: weekly decomposition, ACF, Mann–Kendall + Theil–Sen, demand class, outliers, Vietnamese calendar effects with bootstrap intervals.
- [x] Five models (2 baselines, Holt–Winters, ridge on lag/calendar/event features, ensemble) compared by rolling-origin backtest (MASE, WAPE); split-conformal 80% intervals.
- [x] Five model-based signals with the thresholds in §9; each carries a `method`: plain words for shop owners ("Cách tính"), technical details behind "Chi tiết kỹ thuật".
- [x] The revenue forecast is first; at most 2 cards per signal, 10 per horizon.
- [x] If the analysis fails, the rule signals are still returned.
- [x] Table-driven tests for the calendar, statistics, conformal width, fold count and each signal; a no-leakage test for the features.
- [x] Sample workspace: Holt–Winters 9,8% WAPE on 28 days vs. 16,4% for the flat average; cold analysis about 2,6 s.
- [x] `ai-services` ruff, pyright and pytest pass; `pnpm lint && pnpm typecheck` and the frontend tests pass.
- [x] Checked at 1440px with MSW: recommendations page, month tab.

## Log
- 2026-12-02: Implemented. Backend integration tests need Postgres (`DATABASE_URL`) and were not run locally; the backend was not changed. The Q&A evaluation set was not run: Q&A, prompts, metrics and time resolution were not touched.
