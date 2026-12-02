"""Rolling-origin backtest, model selection and conformal intervals (ADR-0009).

For horizon H the last `folds` non-overlapping windows of H days are held out one at a time; each
model is fitted on the data before the window and forecasts it. Scores:

- MASE: MAE / in-sample MAE of the 7-day seasonal naive (scale-free; < 1 beats that baseline).
- WAPE: Σ|error| / Σ actual over all held-out days.
- Horizon-total error: (actual − forecast) / forecast of each window's total, used for the interval.

The selected model has the lowest MASE. The forecast interval is split-conformal at 80%: the
⌈(n + 1) · 0.8⌉-th smallest absolute total error (capped at the largest) around the forecast.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date, timedelta

import numpy as np
import numpy.typing as npt

from shopilot.signals.models import FORECASTERS, MODELS, ensemble_of

FloatArray = npt.NDArray[np.float64]

COVERAGE = 0.8
MIN_FOLDS = 2
MIN_TRAIN_FACTOR = 4
"""Training data must be at least 4 horizons (and 8 weeks) long."""
MIN_TRAIN_DAYS = 56
MIN_HALF_WIDTH = 0.05


@dataclass(frozen=True)
class ModelScore:
    code: str
    mase: float
    wape: float
    bias: float
    """Mean of (forecast − actual) / actual over windows; positive means over-forecast."""


@dataclass(frozen=True)
class Forecast:
    horizon: int
    model: str
    folds: int
    scores: list[ModelScore]
    values: FloatArray
    """Daily forecast of the next `horizon` days by the selected model."""
    total: float
    low: float
    high: float
    half_width: float
    """Relative half-width of the interval (0.12 = ±12%)."""
    fold_errors: list[float] = field(default_factory=lambda: list[float]())
    last_window_actual: float = 0.0
    """Actual total of the most recent held-out window."""
    last_window_forecast: float = 0.0
    """Selected model's forecast of that window, made from data before it."""

    @property
    def score(self) -> ModelScore:
        return next(s for s in self.scores if s.code == self.model)

    @property
    def baseline(self) -> ModelScore:
        """The better of the two baselines."""
        baselines = {m.code for m in MODELS if m.baseline}
        return min((s for s in self.scores if s.code in baselines), key=lambda s: s.mase)


def fold_count(length: int, horizon: int, wanted: int) -> int:
    train_min = max(MIN_TRAIN_DAYS, MIN_TRAIN_FACTOR * horizon)
    return max(0, min(wanted, (length - train_min) // horizon))


def _naive_scale(history: FloatArray) -> float:
    if len(history) <= 7:
        return 0.0
    return float(np.abs(history[7:] - history[:-7]).mean())


def backtest(values: FloatArray, first_day: date, horizon: int, folds: int) -> Forecast | None:
    """None when there is too little data for 2 folds."""
    n_folds = fold_count(len(values), horizon, folds)
    if n_folds < MIN_FOLDS:
        return None
    codes = [m.code for m in MODELS]
    abs_errors: dict[str, float] = dict.fromkeys(codes, 0.0)
    scaled: dict[str, list[float]] = {code: [] for code in codes}
    biases: dict[str, list[float]] = {code: [] for code in codes}
    totals: dict[str, list[tuple[float, float]]] = {code: [] for code in codes}
    actual_sum = 0.0
    for fold in range(n_folds, 0, -1):
        cut = len(values) - fold * horizon
        train, test = values[:cut], values[cut : cut + horizon]
        scale = _naive_scale(train) or float(np.abs(train).mean()) or 1.0
        predictions = _predict_all(train, first_day, horizon)
        actual_sum += float(test.sum())
        for code in codes:
            prediction = predictions[code]
            error = float(np.abs(prediction - test).sum())
            abs_errors[code] += error
            scaled[code].append(error / horizon / scale)
            total_actual, total_forecast = float(test.sum()), float(prediction.sum())
            totals[code].append((total_actual, total_forecast))
            if total_actual > 0:
                biases[code].append((total_forecast - total_actual) / total_actual)
    scores = [
        ModelScore(
            code=code,
            mase=float(np.mean(scaled[code])),
            wape=abs_errors[code] / actual_sum if actual_sum > 0 else math.inf,
            bias=float(np.mean(biases[code])) if biases[code] else 0.0,
        )
        for code in codes
    ]
    best = min(scores, key=lambda s: (s.mase, codes.index(s.code))).code
    errors = [(a - f) / f for a, f in totals[best] if f > 0]
    half_width = conformal_half_width(errors)
    future = _predict_all(values, first_day, horizon, only=best)[best]
    total = float(future.sum())
    last_actual, last_forecast = totals[best][-1]
    return Forecast(
        horizon=horizon,
        model=best,
        folds=n_folds,
        scores=scores,
        values=future,
        total=total,
        low=total * (1 - half_width),
        high=total * (1 + half_width),
        half_width=half_width,
        fold_errors=errors,
        last_window_actual=last_actual,
        last_window_forecast=last_forecast,
    )


def conformal_half_width(errors: list[float]) -> float:
    if not errors:
        return 0.5
    ranked = sorted(abs(e) for e in errors)
    k = min(len(ranked), math.ceil((len(ranked) + 1) * COVERAGE))
    return max(MIN_HALF_WIDTH, ranked[k - 1])


def _predict_all(
    history: FloatArray, first_day: date, horizon: int, only: str | None = None
) -> dict[str, FloatArray]:
    wanted = [only] if only else [m.code for m in MODELS]
    results: dict[str, FloatArray] = {}
    for code in wanted:
        if code == "ensemble":
            continue
        results[code] = FORECASTERS[code](history, first_day, horizon)
    if "ensemble" in wanted:
        hw = results.get("holt_winters")
        rg = results.get("ridge")
        results["ensemble"] = ensemble_of(
            hw if hw is not None else FORECASTERS["holt_winters"](history, first_day, horizon),
            rg if rg is not None else FORECASTERS["ridge"](history, first_day, horizon),
        )
    return results


def window_start(first_day: date, length: int, horizon: int) -> date:
    """First day of the most recent held-out window."""
    return first_day + timedelta(days=length - horizon)
