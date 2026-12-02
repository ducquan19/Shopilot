"""Features, forecast models and backtest (`signals/features.py`, `models.py`, `backtest.py`)."""

from __future__ import annotations

from datetime import date

import numpy as np
import pytest

from shopilot.signals.backtest import backtest, conformal_half_width, fold_count
from shopilot.signals.features import build_features, feature_specs
from shopilot.signals.models import FORECASTERS, MODELS

FIRST = date(2025, 1, 6)  # a Monday
WEEK = np.array([0.9, 0.85, 0.9, 1.0, 1.1, 1.4, 0.85])


def seasonal_series(days: int, growth: float = 0.0, noise: float = 0.03, seed: int = 3):
    rng = np.random.default_rng(seed)
    t = np.arange(days)
    level = 1_000_000 * (1 + growth * t / 365)
    return level * np.tile(WEEK, days // 7 + 1)[:days] * rng.normal(1, noise, days)


def test_features_do_not_look_past_the_horizon() -> None:
    """Rows for days origin+1 … origin+H must not change when data after the origin changes."""
    horizon, origin = 28, 300
    values = seasonal_series(400)
    changed = values.copy()
    changed[origin + 1 :] *= 5
    targets = range(origin + 1, origin + 1 + horizon)
    assert np.array_equal(
        build_features(values, FIRST, horizon, targets),
        build_features(changed, FIRST, horizon, targets),
    )


def test_features_match_their_specs() -> None:
    features = build_features(seasonal_series(100), FIRST, 7, range(30, 40))
    assert features.shape == (10, len(feature_specs(7)))
    codes = [spec.code for spec in feature_specs(7)]
    values = seasonal_series(100)
    assert features[0, codes.index("lag_h")] == pytest.approx(np.log1p(values[23]))


@pytest.mark.parametrize("code", [m.code for m in MODELS])
def test_every_model_forecasts_the_horizon(code: str) -> None:
    forecast = FORECASTERS[code](seasonal_series(200), FIRST, 28)
    assert forecast.shape == (28,)
    assert (forecast >= 0).all()


def test_models_fall_back_with_short_history() -> None:
    for code in ("holt_winters", "ridge", "ensemble"):
        assert FORECASTERS[code](np.full(10, 5.0), FIRST, 7).shape == (7,)


def test_holt_winters_learns_the_weekly_season() -> None:
    values = seasonal_series(210, noise=0.0)
    forecast = FORECASTERS["holt_winters"](values, FIRST, 7)
    # 210 days from a Monday: the next day is a Monday again.
    assert np.allclose(forecast / forecast.mean(), WEEK / WEEK.mean(), atol=0.02)


@pytest.mark.parametrize(
    ("length", "horizon", "wanted", "expected"),
    [
        (500, 28, 4, 4),
        (200, 28, 4, 3),  # (200 − 112) // 28
        (150, 28, 4, 1),
        (120, 7, 8, 8),
        (70, 7, 8, 2),  # (70 − 56) // 7
    ],
)
def test_fold_count(length: int, horizon: int, wanted: int, expected: int) -> None:
    assert fold_count(length, horizon, wanted) == expected


@pytest.mark.parametrize(
    ("errors", "expected"),
    [
        ([], 0.5),
        ([0.01, -0.02], 0.05),  # floor of ±5%
        ([0.1, -0.2, 0.05, 0.3], 0.3),  # ⌈5 · 0.8⌉ = 4th smallest |error|
        ([0.1, -0.2, 0.05, 0.3, 0.12, 0.08, 0.15, -0.11, 0.09], 0.2),  # 8th of 9
    ],
)
def test_conformal_half_width(errors: list[float], expected: float) -> None:
    assert conformal_half_width(errors) == pytest.approx(expected)


def test_backtest_prefers_a_seasonal_model_over_the_flat_rule() -> None:
    values = seasonal_series(420, growth=0.3)
    result = backtest(values, FIRST, 28, 4)
    assert result is not None
    assert result.folds == 4
    scores = {s.code: s for s in result.scores}
    assert result.model not in ("rule_average",)
    assert result.score.mase < scores["rule_average"].mase
    assert result.score.wape < scores["rule_average"].wape
    assert result.low < result.total < result.high
    assert result.values.shape == (28,)
    assert len(result.fold_errors) == 4


def test_backtest_needs_two_folds() -> None:
    assert backtest(seasonal_series(130), FIRST, 28, 4) is None
    assert backtest(seasonal_series(130), FIRST, 7, 8) is not None


def test_backtest_last_window_is_the_most_recent() -> None:
    values = seasonal_series(200)
    result = backtest(values, FIRST, 7, 8)
    assert result is not None
    assert result.last_window_actual == pytest.approx(values[-7:].sum())
    assert result.last_window_forecast > 0
