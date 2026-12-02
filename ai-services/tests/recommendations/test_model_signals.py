"""Model-based signals (`recommendations/model_signals.py`, `specs/domains.md` §9, ADR-0009)."""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from shopilot.db.sandbox import open_sandbox
from shopilot.qa.profile import load_profile
from shopilot.recommendations import model_signals
from shopilot.recommendations.model_signals import rounded
from shopilot.recommendations.service import build_recommendations, rank
from shopilot.signals.eda import CalendarEffect
from shopilot.signals.pipeline import Analysis, SeriesAnalysis, analyse_series
from tests.recommendations.test_signals import Data

FIRST = date(2025, 3, 3)  # a Monday
WEEK = np.array([0.9, 0.85, 0.9, 1.0, 1.1, 1.4, 0.85])
DAYS = 420


def series(
    *, weekly_growth: float = 0.0, blocks: float = 0.0, last_week: float = 1.0, seed: int = 5
) -> np.ndarray:
    """Daily revenue with a weekly season, 3% noise, compound weekly growth, optional 4-week
    demand blocks (log-normal, sigma `blocks`) and a multiplier on the last 7 days."""
    rng = np.random.default_rng(seed)
    t = np.arange(DAYS)
    values = 1_000_000 * (1 + weekly_growth) ** (t / 7) * np.tile(WEEK, DAYS // 7 + 1)[:DAYS]
    values = values * rng.normal(1, 0.03, DAYS)
    if blocks:
        values *= np.repeat(rng.lognormal(0, blocks, DAYS // 28 + 1), 28)[:DAYS]
    values[-7:] *= last_week
    return values


def analysis(
    total: SeriesAnalysis | None = None,
    products: list[SeriesAnalysis] | None = None,
    effects: list[CalendarEffect] | None = None,
) -> Analysis:
    total = total or analyse_series("total", "Toàn cửa hàng", series(), FIRST)
    return Analysis(FIRST, total.last_day, total, products or [], effects or [], [], 1)


def product(name: str, values: np.ndarray) -> SeriesAnalysis:
    return analyse_series("product", name, values, FIRST)


@pytest.mark.parametrize("value", [96_100_153.0, 9_876_543.0])
def test_forecasts_are_rounded(value: float) -> None:
    assert rounded(value) == (96_100_000 if value >= 10_000_000 else 9_877_000)


def test_revenue_forecast_has_interval_and_method() -> None:
    (draft,) = model_signals.revenue_forecast(analysis(), 28)
    assert draft.signal == "revenue_forecast"
    assert draft.title.startswith("Dự báo doanh thu 28 ngày tới: ")
    assert "nhiều khả năng trong khoảng" in draft.finding
    assert [e["label"] for e in draft.evidence] == [
        "28 ngày gần nhất",
        "Dự báo 28 ngày tới",
        "Độ lệch khi thử lại",
    ]
    assert draft.method is not None
    assert draft.method["name"] == "Dự báo dựa trên lịch sử bán hàng"
    assert draft.method["summary"].startswith("Đã thử dự báo lại 4 lần cho 28 ngày gần đây")
    assert "rolling-origin" in draft.method["details"]
    assert draft.confidence == "high"


def test_revenue_forecast_is_skipped_when_the_interval_is_too_wide() -> None:
    noisy = analyse_series("total", "Toàn cửa hàng", series(blocks=0.3), FIRST)
    assert model_signals.revenue_forecast(analysis(noisy), 28) == []


@pytest.mark.parametrize(
    ("weekly_growth", "area"),
    [
        (0.05, "restock"),  # forecast ≈ +22% vs. the last 28 days
        (-0.05, "product"),  # ≈ −18%
        (0.0, None),
    ],
)
def test_demand_forecast(weekly_growth: float, area: str | None) -> None:
    item = product("Trà đào", series(weekly_growth=weekly_growth))
    drafts = model_signals.demand_forecast(analysis(products=[item]), 28)
    assert [d.area for d in drafts] == ([area] if area else [])
    if area == "restock":
        assert drafts[0].impact is not None and drafts[0].impact > 0


@pytest.mark.parametrize(
    ("last_week", "expected"),
    [
        (1.8, "cao"),
        (0.4, "thấp"),
        (1.0, None),
    ],
)
def test_demand_anomaly(last_week: float, expected: str | None) -> None:
    item = product("Bạc xỉu", series(last_week=last_week))
    drafts = model_signals.demand_anomaly(analysis(products=[item]))
    names = [d for d in drafts if "Bạc xỉu" in d.title]
    if expected is None:
        assert names == []
    else:
        assert len(names) == 1
        assert f"bán {expected} bất thường" in names[0].title
        assert (names[0].impact is None) is (expected == "cao")


@pytest.mark.parametrize(
    ("weekly_growth", "skip", "fires"),
    [
        (0.03, set[str](), True),
        (-0.03, set[str](), True),
        (0.0, set[str](), False),
        (0.03, {"Latte"}, False),  # a rule signal already covers it
    ],
)
def test_trend_shift(weekly_growth: float, skip: set[str], fires: bool) -> None:
    item = product("Latte", series(weekly_growth=weekly_growth))
    drafts = [
        d for d in model_signals.trend_shift(analysis(products=[item]), skip) if "Latte" in d.title
    ]
    assert bool(drafts) is fires
    if fires:
        assert ("tăng đều" in drafts[0].title) is (weekly_growth > 0)
        assert drafts[0].method is not None
        assert drafts[0].method["name"] == "Xu hướng 12 tuần"
        assert "Mann–Kendall" in drafts[0].method["details"]


def test_trend_shift_of_the_shop_has_a_shop_action() -> None:
    total = analyse_series("total", "Toàn cửa hàng", series(weekly_growth=0.03), FIRST)
    (draft,) = model_signals.trend_shift(analysis(total), set())
    assert draft.title == "Doanh thu cửa hàng tăng đều 12 tuần qua"
    assert "Doanh thu cửa hàng" not in draft.action
    assert draft.action.startswith("Tăng dần lượng nhập hàng")


@pytest.mark.parametrize(
    ("effect", "lookahead", "fires"),
    [
        (CalendarEffect("double_day", 12, 0.3, 0.2, 0.4), None, True),
        (CalendarEffect("double_day", 12, -0.2, -0.3, -0.1), None, True),
        (CalendarEffect("double_day", 12, 0.3, -0.05, 0.6), None, False),  # interval spans 0
        (CalendarEffect("payday", 200, 0.03, 0.01, 0.05), None, False),  # below 5%
        # From the analysis end (≈ 26/04/2026), the next double day is 5/5: inside 30 days.
        (CalendarEffect("double_day", 12, 0.3, 0.2, 0.4), 30, True),
        (CalendarEffect("tet_holiday", 12, 0.3, 0.2, 0.4), 30, False),  # Tết is not near
    ],
)
def test_calendar_effect(effect: CalendarEffect, lookahead: int | None, fires: bool) -> None:
    drafts = model_signals.calendar_effect(analysis(effects=[effect]), lookahead)
    assert bool(drafts) is fires
    if fires:
        assert drafts[0].area == "promotion"
        assert (drafts[0].impact is not None) is (effect.lift > 0)


JARGON = ("MASE", "WAPE", "conformal", "rolling", "bootstrap", "Mann", "Theil", "p = ", "tau")


def test_texts_for_shop_owners_have_no_technical_terms() -> None:
    """Technical terms belong in `method.details` only (shown behind "Chi tiết kỹ thuật")."""
    total = analyse_series("total", "Toàn cửa hàng", series(weekly_growth=0.03), FIRST)
    growing = product("Trà đào", series(weekly_growth=0.05))
    spike = product("Bạc xỉu", series(last_week=1.8))
    data = analysis(total, [growing, spike], [CalendarEffect("double_day", 12, 0.3, 0.2, 0.4)])
    drafts = [
        *model_signals.revenue_forecast(data, 28),
        *model_signals.demand_forecast(data, 28),
        *model_signals.demand_anomaly(data),
        *model_signals.trend_shift(data, set()),
        *model_signals.calendar_effect(data, None),
    ]
    assert {d.signal for d in drafts} == {
        "revenue_forecast",
        "demand_forecast",
        "demand_anomaly",
        "trend_shift",
        "calendar_effect",
    }
    for draft in drafts:
        assert draft.method is not None and draft.method["details"]
        shown = [
            draft.title,
            draft.finding,
            draft.action,
            draft.method["name"],
            draft.method["summary"],
            *(str(e["label"]) for e in draft.evidence),
        ]
        for text in shown:
            assert not any(term in text for term in JARGON), (draft.signal, text)


def test_rank_puts_the_revenue_forecast_first_and_caps_each_signal() -> None:
    def item(signal: str, impact: int | None) -> dict[str, Any]:
        return {"signal": signal, "impactVnd": impact, "confidence": "high"}

    items = [item("high_returns", None)] * 5 + [
        item("product_rising", 9),
        item("revenue_forecast", None),
    ]
    ranked = rank(items)
    assert [i["signal"] for i in ranked] == [
        "revenue_forecast",
        "product_rising",
        "high_returns",
        "high_returns",
    ]


def test_month_recommendations_include_the_forecast_with_its_method(tmp_path: Path) -> None:
    start, end = date(2025, 6, 2), date(2026, 9, 5)
    data = Data(start, end)
    path = data.build(tmp_path / "ws" / "warehouse.duckdb")
    connection = open_sandbox(path)
    try:
        body = build_recommendations(connection, load_profile(connection), "month")
    finally:
        connection.close()
    first = body["items"][0]
    assert first["signal"] == "revenue_forecast"
    assert first["method"]["name"]
    assert all("method" in item for item in body["items"])
    assert first["horizon"] == "month"
    start_text = (end - timedelta(days=27)).strftime("%d/%m/%Y")
    assert first["evidence"][0]["question"] == (
        f"Doanh thu từ {start_text} đến 05/09/2026 là bao nhiêu?"
    )
