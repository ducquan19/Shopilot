"""Overview service (F09) on the small flat sales fixture of the Q&A tests.

Completed sales: 02/2026 150.000đ (S3 is cancelled), 05/2026 40.000đ, 06/2026 60.000đ,
07/2026 280.000đ (2 orders), 08/2026 510.000đ (4 orders, 6 units), 05/09/2026 90.000đ.
Latest data date (anchor) 05/09/2026.
"""

from dataclasses import replace
from datetime import date
from pathlib import Path
from typing import Any

import pytest

from shopilot.api.schemas import AnswerRequest
from shopilot.db.connection import connect
from shopilot.overview.service import overview, parse_period
from shopilot.qa.service import AnswerStore, answer_question
from shopilot.recommendations.service import recommendations
from shopilot.semantic.model import SemanticModel
from tests.qa.fake_llm import FakeLLM, plan, time
from tests.qa.test_service import NOW, SALES, SALES_MODEL, build_warehouse

TODAY = date(2026, 11, 30)


@pytest.fixture
def warehouse(tmp_path: Path) -> Path:
    return build_warehouse(tmp_path / "ws" / "warehouse.duckdb", SALES, SALES_MODEL)


def _kpis(body: dict[str, Any]) -> dict[str, tuple[Any, Any, Any]]:
    return {k["metric"]: (k["value"], k["previousValue"], k["changePct"]) for k in body["kpis"]}


def test_last_month_kpis_compare_with_the_month_before(warehouse: Path) -> None:
    body = overview(warehouse, "last_month", TODAY)
    assert body["period"] == {
        "label": "tháng vừa rồi",
        "start": "2026-08-01",
        "end": "2026-08-31",
        "partial": False,
    }
    assert body["anchor"] == {"date": "2026-09-05", "rule": "latest_data", "dataEndsAt": None}
    assert [k["metric"] for k in body["kpis"]] == ["revenue", "order_count", "aov", "units_sold"]
    assert _kpis(body) == {
        "revenue": (510_000, 280_000, 82.1),
        "order_count": (4, 2, 100.0),
        "aov": (127_500, 140_000, -8.9),
        "units_sold": (6, 2, 200.0),
    }


def test_partial_quarter_compares_the_same_number_of_days(warehouse: Path) -> None:
    body = overview(warehouse, "this_quarter", TODAY)
    assert body["period"]["start"] == "2026-07-01"
    assert body["period"]["end"] == "2026-09-05"
    assert body["period"]["partial"] is True
    # 01/07–05/09 vs. 01/04–06/06 (§7): 880.000đ vs. 40.000đ + 60.000đ.
    assert _kpis(body)["revenue"] == (880_000, 100_000, 780.0)


@pytest.mark.parametrize(
    ("key", "start", "revenue"),
    [("this_year", "2026-01-01", 1_130_000), ("all", "2026-02-10", 1_130_000)],
)
def test_no_comparison_when_the_previous_period_is_outside_the_data(
    warehouse: Path, key: str, start: str, revenue: int
) -> None:
    period = parse_period(key)
    assert period is not None
    body = overview(warehouse, period, TODAY)
    assert body["period"]["start"] == start
    assert body["period"]["partial"] is (key == "this_year")
    assert _kpis(body)["revenue"] == (revenue, None, None)


def test_charts_cover_the_full_range_top_products_and_channels(warehouse: Path) -> None:
    body = overview(warehouse, "last_month", TODAY)
    assert body["monthlyRevenue"] == [
        {"month": "2026-02", "revenue": 150_000},
        {"month": "2026-03", "revenue": 0},
        {"month": "2026-04", "revenue": 0},
        {"month": "2026-05", "revenue": 40_000},
        {"month": "2026-06", "revenue": 60_000},
        {"month": "2026-07", "revenue": 280_000},
        {"month": "2026-08", "revenue": 510_000},
        {"month": "2026-09", "revenue": 90_000},
    ]
    assert body["topProducts"] == [
        {"name": "Trà sữa", "revenue": 300_000},
        {"name": "Cà phê", "revenue": 140_000},
        {"name": "Bánh", "revenue": 70_000},
    ]
    assert body["channelShare"] == [
        {"channel": "GrabFood", "revenue": 300_000, "sharePct": 58.8},
        {"channel": "Cửa hàng", "revenue": 210_000, "sharePct": 41.2},
    ]
    # F09: the 3 highest-impact recommendations of "Tháng này".
    top = recommendations(warehouse, "month")["items"]
    assert len(top) > 3
    assert body["topRecommendations"] == top[:3]


def test_overview_equals_the_chatbot_answer_for_the_same_period(warehouse: Path) -> None:
    llm = FakeLLM(
        [plan(time=time("last_month", "tháng vừa rồi"))],
        [{"text": "Doanh thu tháng vừa rồi là 510.000đ.", "followups": []}],
    )
    request = AnswerRequest.model_validate(
        {"question": "Tổng doanh thu tháng vừa rồi?", "now": NOW.isoformat(), "history": []}
    )
    body = answer_question(
        warehouse=warehouse, store=AnswerStore(warehouse.parent / "a"), request=request, llm=llm
    )
    assert "510.000đ" in body["text"]
    assert _kpis(overview(warehouse, "last_month", TODAY))["revenue"][0] == 510_000


def test_a_missing_role_gives_no_value_and_a_reason(tmp_path: Path) -> None:
    flat = SALES_MODEL.sales_sets[0].flat
    assert flat is not None
    model = SemanticModel(
        sales_sets=(replace(SALES_MODEL.sales_sets[0], flat=replace(flat, quantity=None)),)
    )
    path = build_warehouse(tmp_path / "ws" / "warehouse.duckdb", SALES, model)
    units = next(
        k for k in overview(path, "last_month", TODAY)["kpis"] if k["metric"] == "units_sold"
    )
    assert units == {
        "metric": "units_sold",
        "label": "Số lượng bán",
        "value": None,
        "previousValue": None,
        "changePct": None,
        "unavailableReason": "Chưa có cột số lượng",
    }


@pytest.mark.parametrize("initialized", [False, True])
def test_a_workspace_without_data_gets_the_empty_overview(
    tmp_path: Path, initialized: bool
) -> None:
    path = tmp_path / "ws" / "warehouse.duckdb"
    if initialized:  # PUT /workspaces/{id} creates an empty DuckDB file
        path.parent.mkdir(parents=True)
        connect(path).close()
    body = overview(path, "last_month", TODAY)
    assert body["anchor"] == {"date": "2026-11-30", "rule": "today", "dataEndsAt": None}
    assert body["period"]["start"] == "2026-10-01"
    assert all(k["value"] is None for k in body["kpis"])
    assert body["monthlyRevenue"] == body["topProducts"] == body["channelShare"] == []


def test_parse_period_accepts_only_contract_values() -> None:
    assert parse_period("this_quarter") == "this_quarter"
    assert parse_period("next_year") is None
