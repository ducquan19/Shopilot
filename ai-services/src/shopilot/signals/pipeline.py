"""Time-series analysis of a workspace (ADR-0009, `specs/domains.md` §9).

Steps, as in a forecasting study:

1. Data preparation: daily revenue of the shop and of its main products from `metric_query`
   (the only metric definitions), missing days filled with 0.
2. EDA: weekly decomposition, autocorrelation, Mann–Kendall trend on weekly totals, demand class,
   outliers, calendar effects of Vietnamese events.
3. Feature engineering (`features.py`) and models (`models.py`).
4. Rolling-origin backtest, model selection and conformal intervals (`backtest.py`).

The result feeds the model-based signals in `recommendations/` and the analysis report.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

import duckdb
import numpy as np
import numpy.typing as npt

from shopilot.db.sandbox import run_query
from shopilot.semantic.metrics import Dimension, metric_query, period_filter
from shopilot.signals.backtest import Forecast, backtest, conformal_half_width
from shopilot.signals.eda import (
    CalendarEffect,
    DemandClass,
    TrendTest,
    acf,
    calendar_effects,
    decompose,
    demand_class,
    mann_kendall,
    outliers,
)
from shopilot.signals.features import feature_specs
from shopilot.signals.models import ridge_coefficients

FloatArray = npt.NDArray[np.float64]
SeriesKind = Literal["total", "product"]

HISTORY_DAYS = 730
MIN_DAYS = 42
"""Below 6 weeks of data no series is analysed."""
PRODUCT_LOOKBACK = 90
MAX_PRODUCTS = 12
PRODUCT_MIN_AGE = 84
"""A product is modelled when first sold ≥ 12 weeks before the latest date."""
TREND_WEEKS = 12
HORIZONS: dict[int, int] = {7: 8, 28: 4}
"""Forecast horizon in days → number of backtest folds."""
QUERY_ROWS = 200_000
ROBUST_TREND_WINDOW = 29


@dataclass(frozen=True)
class Anomaly:
    """The last 7 days against the forecast made from the data before them."""

    actual: float
    forecast: float
    half_width: float

    @property
    def deviation(self) -> float:
        return self.actual / self.forecast - 1 if self.forecast > 0 else 0.0

    @property
    def flagged(self) -> bool:
        return self.forecast > 0 and abs(self.deviation) > self.half_width


@dataclass(frozen=True)
class SeriesAnalysis:
    kind: SeriesKind
    name: str
    first_day: date
    values: FloatArray
    trend_strength: float
    seasonal_strength: float
    weekday_profile: FloatArray
    acf7: float
    demand: DemandClass
    adi: float
    cv2: float
    trend: TrendTest
    weekly: FloatArray
    """Weekly totals (7-day blocks ending at the latest date) used for the trend test."""
    outlier_days: list[date]
    forecasts: dict[int, Forecast]
    anomaly: Anomaly | None

    @property
    def last_day(self) -> date:
        return self.first_day + timedelta(days=len(self.values) - 1)


@dataclass(frozen=True)
class FeatureWeight:
    code: str
    label: str
    group: str
    weight: float


@dataclass(frozen=True)
class Analysis:
    start: date
    end: date
    total: SeriesAnalysis | None
    products: list[SeriesAnalysis]
    effects: list[CalendarEffect]
    feature_weights: list[FeatureWeight]
    product_count: int
    """Products sold in the lookback window, modelled or not."""

    def product(self, name: str) -> SeriesAnalysis | None:
        return next((p for p in self.products if p.name == name), None)


def _number(value: object) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return 0.0
    return float(value)


def _as_date(value: object) -> date | None:
    return value if isinstance(value, date) else None


def _daily(
    connection: duckdb.DuckDBPyConnection,
    start: date,
    end: date,
    dimensions: Sequence[Dimension],
) -> list[tuple[object, ...]]:
    sql = metric_query("revenue", where=period_filter(start, end), dimensions=dimensions)
    return run_query(connection, sql, max_rows=QUERY_ROWS).rows


def _fill(points: dict[date, float], start: date, end: date) -> FloatArray:
    length = (end - start).days + 1
    values = np.zeros(length, dtype=np.float64)
    for day, value in points.items():
        index = (day - start).days
        if 0 <= index < length:
            values[index] = value
    return values


def weekly_totals(values: FloatArray, weeks: int) -> FloatArray:
    """Totals of the last `weeks` complete 7-day blocks ending at the latest day, oldest first."""
    blocks = min(weeks, len(values) // 7)
    if blocks == 0:
        return np.zeros(0)
    tail = values[len(values) - 7 * blocks :]
    return tail.reshape(blocks, 7).sum(axis=1)


def _rolling_median(values: FloatArray, window: int) -> FloatArray:
    half = window // 2
    padded = np.pad(values, half, mode="edge")
    view = np.lib.stride_tricks.sliding_window_view(padded, window)
    return np.median(view, axis=1)


def analyse_series(
    kind: SeriesKind, name: str, values: FloatArray, first_day: date
) -> SeriesAnalysis:
    weekdays = np.array(
        [(first_day + timedelta(days=i)).weekday() for i in range(len(values))], dtype=np.int64
    )
    parts = decompose(values, weekdays)
    demand, adi, cv2 = demand_class(values)
    weekly = weekly_totals(values, TREND_WEEKS)
    forecasts: dict[int, Forecast] = {}
    for horizon, folds in HORIZONS.items():
        found = backtest(values, first_day, horizon, folds)
        if found is not None:
            forecasts[horizon] = found
    anomaly: Anomaly | None = None
    week = forecasts.get(7)
    if week is not None and len(week.fold_errors) >= 3:
        # Calibrate on the earlier folds only, so the last week does not widen its own band.
        anomaly = Anomaly(
            actual=week.last_window_actual,
            forecast=week.last_window_forecast,
            half_width=conformal_half_width(week.fold_errors[:-1]),
        )
    return SeriesAnalysis(
        kind=kind,
        name=name,
        first_day=first_day,
        values=values,
        trend_strength=parts.trend_strength,
        seasonal_strength=parts.seasonal_strength,
        weekday_profile=parts.weekday_profile,
        acf7=float(acf(values, 7)[7]) if len(values) > 7 else 0.0,
        demand=demand,
        adi=adi,
        cv2=cv2,
        trend=mann_kendall(weekly),
        weekly=weekly,
        outlier_days=[first_day + timedelta(days=int(i)) for i in outliers(parts.resid)],
        forecasts=forecasts,
        anomaly=anomaly,
    )


def _effects(series: SeriesAnalysis) -> list[CalendarEffect]:
    values = series.values
    days = [series.first_day + timedelta(days=i) for i in range(len(values))]
    weekdays = np.array([d.weekday() for d in days], dtype=np.int64)
    seasonal = decompose(values, weekdays).seasonal
    # A rolling median keeps single event days and the Tết week out of the baseline level.
    baseline = _rolling_median(values, ROBUST_TREND_WINDOW) + seasonal
    return calendar_effects(values, days, baseline)


def _feature_weights(series: SeriesAnalysis) -> list[FeatureWeight]:
    horizon = 28 if 28 in series.forecasts else 7
    weights = ridge_coefficients(series.values, series.first_day, horizon)
    if weights is None:
        return []
    specs = feature_specs(horizon)
    found = [
        FeatureWeight(spec.code, spec.label, spec.group, float(weight))
        for spec, weight in zip(specs, weights, strict=True)
    ]
    return sorted(found, key=lambda f: -abs(f.weight))


def analyse(connection: duckdb.DuckDBPyConnection, data_start: date, data_end: date) -> Analysis:
    start = max(data_start, data_end - timedelta(days=HISTORY_DAYS - 1))
    if (data_end - start).days + 1 < MIN_DAYS:
        return Analysis(start, data_end, None, [], [], [], 0)
    total_points = {
        day: _number(value)
        for key, value in _daily(connection, start, data_end, ["day"])
        if (day := _as_date(key)) is not None
    }
    total = analyse_series("total", "Toàn cửa hàng", _fill(total_points, start, data_end), start)

    by_product: dict[str, dict[date, float]] = {}
    for day_key, product, value in _daily(connection, start, data_end, ["day", "product"]):
        day = _as_date(day_key)
        if day is None or product is None:
            continue
        by_product.setdefault(str(product), {})[day] = _number(value)
    lookback = data_end - timedelta(days=PRODUCT_LOOKBACK - 1)
    recent = {
        name: sum(v for d, v in points.items() if d >= lookback)
        for name, points in by_product.items()
    }
    eligible = [
        name
        for name, points in by_product.items()
        if recent[name] > 0 and min(points) <= data_end - timedelta(days=PRODUCT_MIN_AGE)
    ]
    chosen = sorted(eligible, key=lambda name: (-recent[name], name))[:MAX_PRODUCTS]
    products: list[SeriesAnalysis] = []
    for name in chosen:
        points = by_product[name]
        first = max(start, min(points))
        products.append(analyse_series("product", name, _fill(points, first, data_end), first))
    return Analysis(
        start=start,
        end=data_end,
        total=total,
        products=products,
        effects=_effects(total),
        feature_weights=_feature_weights(total),
        product_count=sum(1 for value in recent.values() if value > 0),
    )
