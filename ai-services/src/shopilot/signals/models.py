"""Forecast models compared by the backtest (ADR-0009).

Every model maps a daily history to the next `horizon` days. Baselines come first: a model must
beat them in the backtest to be used.

| Code | Model |
|---|---|
| `seasonal_naive` | Repeat the last 7 days |
| `rule_average` | Flat average of the last 28 days (the MVP rule) |
| `holt_winters` | Additive Holt–Winters on log1p, damped trend, weekly season, grid-searched |
| `ridge` | Ridge regression on lag, rolling, calendar and Vietnamese event features |
| `ensemble` | Mean of `holt_winters` and `ridge` |
"""

from __future__ import annotations

import itertools
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, timedelta

import numpy as np
import numpy.typing as npt

from shopilot.signals.features import build_features

FloatArray = npt.NDArray[np.float64]
Forecaster = Callable[[FloatArray, date, int], FloatArray]
"""(history, first day of history, horizon) → forecast of the next `horizon` days."""

PERIOD = 7
HW_HISTORY = 365
HW_ALPHAS = (0.05, 0.1, 0.2, 0.35, 0.5)
HW_BETAS = (0.0, 0.01, 0.05)
HW_GAMMAS = (0.05, 0.15, 0.3)
HW_PHI = 0.9
RIDGE_ALPHA = 3.0
RIDGE_MIN_ROWS = 42


@dataclass(frozen=True)
class ModelInfo:
    code: str
    label: str
    baseline: bool


MODELS: tuple[ModelInfo, ...] = (
    ModelInfo("seasonal_naive", "Lặp lại 7 ngày gần nhất (seasonal naive)", True),
    ModelInfo("rule_average", "Trung bình 28 ngày (luật cũ)", True),
    ModelInfo("holt_winters", "Holt–Winters (xu hướng tắt dần, mùa vụ tuần)", False),
    ModelInfo("ridge", "Hồi quy Ridge trên đặc trưng trễ, lịch và sự kiện", False),
    ModelInfo("ensemble", "Kết hợp Holt–Winters + Ridge", False),
)
MODEL_LABELS: dict[str, str] = {model.code: model.label for model in MODELS}


def seasonal_naive(history: FloatArray, first_day: date, horizon: int) -> FloatArray:
    del first_day
    if len(history) < PERIOD:
        return np.full(horizon, float(history.mean()) if len(history) else 0.0)
    last = history[-PERIOD:]
    return np.array([last[i % PERIOD] for i in range(horizon)], dtype=np.float64)


def rule_average(history: FloatArray, first_day: date, horizon: int) -> FloatArray:
    del first_day
    window = history[-28:]
    return np.full(horizon, float(window.mean()) if len(window) else 0.0)


GRID = np.array(list(itertools.product(HW_ALPHAS, HW_BETAS, HW_GAMMAS)), dtype=np.float64)


def _holt_winters_grid(y: FloatArray) -> tuple[int, FloatArray, FloatArray, FloatArray]:
    """Additive damped HW run for every grid point at once; returns the index of the point with
    the lowest one-step-ahead SSE and the final level, trend and season of all points."""
    alpha, beta, gamma = GRID[:, 0], GRID[:, 1], GRID[:, 2]
    points = len(GRID)
    level = np.full(points, float(y[:PERIOD].mean()))
    trend = np.zeros(points)
    season = np.tile(y[:PERIOD] - float(y[:PERIOD].mean()), (points, 1))
    sse = np.zeros(points)
    for t in range(PERIOD, len(y)):
        value = float(y[t])
        slot = t % PERIOD
        s = season[:, slot].copy()
        error = value - (level + HW_PHI * trend + s)
        sse += error * error
        previous = level
        level = alpha * (value - s) + (1 - alpha) * (previous + HW_PHI * trend)
        trend = beta * (level - previous) + (1 - beta) * HW_PHI * trend
        season[:, slot] = gamma * (value - level) + (1 - gamma) * s
    return int(np.argmin(sse)), level, trend, season


def holt_winters(history: FloatArray, first_day: date, horizon: int) -> FloatArray:
    """Smoothing parameters by grid search on the one-step-ahead SSE (log1p scale)."""
    del first_day
    y = np.log1p(np.maximum(history[-HW_HISTORY:], 0.0))
    if len(y) < 2 * PERIOD:
        return rule_average(history, date.min, horizon)
    best, levels, trends, seasons = _holt_winters_grid(y)
    damp = np.cumsum(HW_PHI ** np.arange(1, horizon + 1))
    seasonal = np.array([seasons[best, (len(y) + h) % PERIOD] for h in range(horizon)])
    return np.maximum(np.expm1(levels[best] + damp * trends[best] + seasonal), 0.0)


def ridge_fit(features: FloatArray, target: FloatArray, alpha: float) -> FloatArray:
    """Closed-form ridge on standardised features, packed as [intercept, *weights, *means,
    *scales] for `ridge_predict`."""
    means = features.mean(axis=0)
    scales = features.std(axis=0)
    scales[scales == 0] = 1.0
    x = (features - means) / scales
    gram = x.T @ x + alpha * np.eye(x.shape[1])
    weights = np.linalg.solve(gram, x.T @ (target - target.mean()))
    return np.concatenate([[float(target.mean())], weights, means, scales])


def ridge_predict(model: FloatArray, features: FloatArray) -> FloatArray:
    k = features.shape[1]
    intercept, weights = model[0], model[1 : 1 + k]
    means, scales = model[1 + k : 1 + 2 * k], model[1 + 2 * k :]
    return intercept + ((features - means) / scales) @ weights


def ridge_coefficients(history: FloatArray, first_day: date, horizon: int) -> FloatArray | None:
    """Standardised ridge weights (for the feature-importance table); None with too little data."""
    start = horizon + 7
    if len(history) - start < RIDGE_MIN_ROWS:
        return None
    rows = range(start, len(history))
    features = build_features(history, first_day, horizon, rows)
    model = ridge_fit(features, np.log1p(np.maximum(history[start:], 0.0)), RIDGE_ALPHA)
    return model[1 : 1 + features.shape[1]]


def ridge(history: FloatArray, first_day: date, horizon: int) -> FloatArray:
    start = horizon + 7
    if len(history) - start < RIDGE_MIN_ROWS:
        return holt_winters(history, first_day, horizon)
    train = range(start, len(history))
    features = build_features(history, first_day, horizon, train)
    target = np.log1p(np.maximum(history[start:], 0.0))
    model = ridge_fit(features, target, RIDGE_ALPHA)
    future = build_features(
        history, first_day, horizon, range(len(history), len(history) + horizon)
    )
    return np.maximum(np.expm1(ridge_predict(model, future)), 0.0)


def ensemble_of(holt_winters_forecast: FloatArray, ridge_forecast: FloatArray) -> FloatArray:
    return (holt_winters_forecast + ridge_forecast) / 2.0


def ensemble(history: FloatArray, first_day: date, horizon: int) -> FloatArray:
    return ensemble_of(
        holt_winters(history, first_day, horizon), ridge(history, first_day, horizon)
    )


FORECASTERS: dict[str, Forecaster] = {
    "seasonal_naive": seasonal_naive,
    "rule_average": rule_average,
    "holt_winters": holt_winters,
    "ridge": ridge,
    "ensemble": ensemble,
}


def future_days(first_day: date, length: int, horizon: int) -> list[date]:
    start = first_day + timedelta(days=length)
    return [start + timedelta(days=h) for h in range(horizon)]
