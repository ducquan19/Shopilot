"""Exploratory analysis of a daily series (ADR-0009): decomposition, autocorrelation, trend test,
demand class, outliers and calendar effects. Pure numpy; every input comes from query results.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date
from typing import Literal

import numpy as np
import numpy.typing as npt

from shopilot.signals.calendar import EVENTS, event_matrix

FloatArray = npt.NDArray[np.float64]
DemandClass = Literal["smooth", "erratic", "intermittent", "lumpy"]

PERIOD = 7
# Syntetos–Boylan–Croston cut-offs.
ADI_CUT = 1.32
CV2_CUT = 0.49
# Hampel filter: robust z-score above this is an outlier.
OUTLIER_Z = 3.5
MAD_SCALE = 1.4826
# Calendar effects: bootstrap resamples, minimum event days, confidence level.
BOOTSTRAP = 1000
MIN_EVENT_DAYS = 4
EFFECT_LEVEL = 0.9
SEED = 20261202


@dataclass(frozen=True)
class Decomposition:
    trend: FloatArray
    seasonal: FloatArray
    resid: FloatArray
    trend_strength: float
    """Hyndman's F_T = max(0, 1 − Var(R) / Var(T + R)), in [0, 1]."""
    seasonal_strength: float
    """Hyndman's F_S = max(0, 1 − Var(R) / Var(S + R)), in [0, 1]."""
    weekday_profile: FloatArray
    """Seasonal index of Monday…Sunday as a share of the level (0.1 = 10% above)."""


@dataclass(frozen=True)
class TrendTest:
    tau: float
    z: float
    p_value: float
    slope: float
    """Theil–Sen slope per step."""


@dataclass(frozen=True)
class CalendarEffect:
    code: str
    days: int
    lift: float
    """Mean ratio of actual to baseline on event days, minus 1 (0.25 = 25% above)."""
    low: float
    high: float

    @property
    def significant(self) -> bool:
        return self.low > 0 or self.high < 0


def moving_average(values: FloatArray, window: int) -> FloatArray:
    """Centered moving average (2×m for even windows); edges use the nearest full value."""
    n = len(values)
    if n < window:
        return np.full(n, float(values.mean()) if n else 0.0)
    kernel = np.ones(window) / window
    if window % 2 == 0:
        kernel = np.convolve(kernel, np.array([0.5, 0.5]))
    smooth = np.convolve(values, kernel, mode="valid")
    pad = n - len(smooth)
    left = pad // 2
    return np.concatenate([np.full(left, smooth[0]), smooth, np.full(pad - left, smooth[-1])])


def decompose(values: FloatArray, weekdays: npt.NDArray[np.int64]) -> Decomposition:
    """Additive classical decomposition with a weekly season (period 7).

    `weekdays` is 0 (Monday) … 6 (Sunday) for each value.
    """
    trend = moving_average(values, PERIOD)
    detrended = values - trend
    means = np.zeros(PERIOD)
    for day in range(PERIOD):
        mask = weekdays == day
        if mask.any():
            means[day] = float(detrended[mask].mean())
    means -= means.mean()
    seasonal = means[weekdays]
    resid = values - trend - seasonal
    level = float(values.mean()) or 1.0
    return Decomposition(
        trend=trend,
        seasonal=seasonal,
        resid=resid,
        trend_strength=_strength(resid, trend + resid),
        seasonal_strength=_strength(resid, seasonal + resid),
        weekday_profile=means / level,
    )


def _strength(resid: FloatArray, total: FloatArray) -> float:
    variance = float(total.var())
    if variance <= 0:
        return 0.0
    return max(0.0, 1.0 - float(resid.var()) / variance)


def acf(values: FloatArray, lags: int) -> FloatArray:
    """Sample autocorrelation for lags 0…`lags`."""
    centered = values - values.mean()
    denominator = float(np.dot(centered, centered))
    result = np.zeros(lags + 1)
    if denominator <= 0:
        return result
    for lag in range(min(lags, len(values) - 1) + 1):
        result[lag] = float(np.dot(centered[: len(values) - lag], centered[lag:])) / denominator
    return result


def _normal_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def mann_kendall(values: FloatArray) -> TrendTest:
    """Mann–Kendall trend test (normal approximation with tie correction) and Theil–Sen slope."""
    n = len(values)
    if n < 4:
        return TrendTest(0.0, 0.0, 1.0, 0.0)
    diffs = values[None, :] - values[:, None]
    upper = np.triu_indices(n, k=1)
    pair_diffs = diffs[upper]
    s = float(np.sign(pair_diffs).sum())
    _, counts = np.unique(values, return_counts=True)
    ties = float(sum(int(c) * (int(c) - 1) * (2 * int(c) + 5) for c in counts if c > 1))
    variance = (n * (n - 1) * (2 * n + 5) - ties) / 18.0
    if variance <= 0:
        return TrendTest(0.0, 0.0, 1.0, 0.0)
    if s > 0:
        z = (s - 1) / math.sqrt(variance)
    elif s < 0:
        z = (s + 1) / math.sqrt(variance)
    else:
        z = 0.0
    p_value = 2.0 * (1.0 - _normal_cdf(abs(z)))
    steps = (upper[1] - upper[0]).astype(np.float64)
    slope = float(np.median(pair_diffs / steps))
    tau = s / (n * (n - 1) / 2.0)
    return TrendTest(tau, z, p_value, slope)


def demand_class(values: FloatArray) -> tuple[DemandClass, float, float]:
    """Syntetos–Boylan class with the average inter-demand interval (ADI) and CV² of sizes."""
    sizes = values[values > 0]
    if len(sizes) == 0:
        return "lumpy", math.inf, 0.0
    adi = len(values) / len(sizes)
    mean = float(sizes.mean())
    cv2 = float(sizes.var() / (mean * mean)) if mean > 0 else 0.0
    if adi < ADI_CUT:
        return ("smooth" if cv2 < CV2_CUT else "erratic"), adi, cv2
    return ("intermittent" if cv2 < CV2_CUT else "lumpy"), adi, cv2


def outliers(resid: FloatArray) -> npt.NDArray[np.int64]:
    """Indices whose robust z-score (median / MAD) exceeds 3.5 (Hampel)."""
    median = float(np.median(resid))
    mad = float(np.median(np.abs(resid - median))) * MAD_SCALE
    if mad <= 0:
        return np.zeros(0, dtype=np.int64)
    z = np.abs(resid - median) / mad
    return np.flatnonzero(z > OUTLIER_Z).astype(np.int64)


def calendar_effects(
    values: FloatArray, days: list[date], baseline: FloatArray
) -> list[CalendarEffect]:
    """Lift of each calendar event over `baseline` (trend + weekly season), with a percentile
    bootstrap confidence interval at 90%. Events with fewer than 4 days are skipped."""
    flags = event_matrix(days)
    usable = baseline > 0
    ratios = np.where(usable, values / np.where(usable, baseline, 1.0), np.nan)
    rng = np.random.default_rng(SEED)
    effects: list[CalendarEffect] = []
    tail = (1.0 - EFFECT_LEVEL) / 2.0
    for column, event in enumerate(EVENTS):
        sample = ratios[(flags[:, column] > 0) & usable]
        sample = sample[~np.isnan(sample)]
        if len(sample) < MIN_EVENT_DAYS:
            continue
        draws = rng.choice(sample, size=(BOOTSTRAP, len(sample)), replace=True).mean(axis=1)
        effects.append(
            CalendarEffect(
                code=event.code,
                days=len(sample),
                lift=float(sample.mean()) - 1.0,
                low=float(np.quantile(draws, tail)) - 1.0,
                high=float(np.quantile(draws, 1.0 - tail)) - 1.0,
            )
        )
    return effects
