"""EDA statistics (`signals/eda.py`, ADR-0009)."""

from __future__ import annotations

from datetime import date, timedelta

import numpy as np
import pytest

from shopilot.signals.eda import (
    acf,
    calendar_effects,
    decompose,
    demand_class,
    mann_kendall,
    moving_average,
    outliers,
)

FIRST = date(2025, 1, 6)  # a Monday


def weekdays(n: int) -> np.ndarray:
    return np.array([(FIRST + timedelta(days=i)).weekday() for i in range(n)], dtype=np.int64)


def test_moving_average_of_a_constant_is_the_constant() -> None:
    assert np.allclose(moving_average(np.full(30, 5.0), 7), 5.0)


def test_decompose_recovers_a_weekly_pattern() -> None:
    pattern = np.array([0, 0, 0, 0, 20, 40, -60], dtype=np.float64)
    values = 100 + np.tile(pattern, 20)
    parts = decompose(values, weekdays(len(values)))
    assert np.allclose(parts.weekday_profile * values.mean(), pattern - pattern.mean(), atol=1e-6)
    assert parts.seasonal_strength > 0.99
    assert np.allclose(parts.resid, 0, atol=1e-6)


def test_acf_of_a_weekly_series_peaks_at_lag_7() -> None:
    values = np.tile(np.array([1, 1, 1, 1, 1, 5, 9], dtype=np.float64), 12)
    result = acf(values, 7)
    assert result[0] == pytest.approx(1.0)
    assert result[7] > 0.8
    assert result[7] > abs(result[3])


@pytest.mark.parametrize(
    ("values", "significant", "sign"),
    [
        (np.arange(12, dtype=np.float64), True, 1),
        (np.arange(12, 0, -1, dtype=np.float64), True, -1),
        (np.array([5, 7, 5, 7, 5, 7, 5, 7, 5, 7, 5, 7], dtype=np.float64), False, 0),
        (np.full(12, 3.0), False, 0),
    ],
)
def test_mann_kendall(values: np.ndarray, significant: bool, sign: int) -> None:
    test = mann_kendall(values)
    assert (test.p_value < 0.05) is significant
    assert np.sign(test.slope) == sign


def test_theil_sen_slope_of_a_line_with_one_outlier() -> None:
    values = 10 + 2.0 * np.arange(12, dtype=np.float64)
    values[5] = 500
    assert mann_kendall(values).slope == pytest.approx(2.0)


@pytest.mark.parametrize(
    ("values", "expected"),
    [
        (np.full(20, 10.0), "smooth"),
        (np.tile(np.array([1.0, 30.0]), 10), "erratic"),
        (np.tile(np.array([10.0, 0.0, 0.0]), 10), "intermittent"),
        (np.tile(np.array([1.0, 0.0, 0.0, 40.0, 0.0, 0.0]), 5), "lumpy"),
    ],
)
def test_demand_class(values: np.ndarray, expected: str) -> None:
    assert demand_class(values)[0] == expected


def test_outliers_flags_a_spike_only() -> None:
    rng = np.random.default_rng(1)
    resid = rng.normal(0, 1, 100)
    resid[42] = 25
    assert outliers(resid).tolist() == [42]
    assert outliers(np.zeros(10)).tolist() == []


def test_calendar_effects_detects_a_double_day_lift() -> None:
    days = [date(2024, 1, 1) + timedelta(days=i) for i in range(730)]
    rng = np.random.default_rng(7)
    baseline = np.full(len(days), 1_000_000.0)
    values = baseline * rng.normal(1.0, 0.03, len(days))
    for i, day in enumerate(days):
        if day.day == day.month and day.month >= 2:
            values[i] *= 1.4
    effects = {effect.code: effect for effect in calendar_effects(values, days, baseline)}
    double = effects["double_day"]
    assert double.days == 22
    assert double.lift == pytest.approx(0.4, abs=0.05)
    assert double.significant
    # 2/2–5/5 are also paydays, so payday picks up a tiny share of the lift: well under the
    # 5% the calendar_effect signal needs.
    assert abs(effects["payday"].lift) < 0.02
