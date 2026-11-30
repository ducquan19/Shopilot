"""§9 signal thresholds, one table row per signal: fires at the threshold, not just below it.

The base data is "quiet": 6 products × 1 completed order of 100.000đ every day from 01/06/2026
to 05/09/2026 (anchor 05/09/2026; full months 06, 07, 08/2026), one channel, no customers.
"""

from collections.abc import Iterable
from datetime import date, timedelta
from pathlib import Path
from typing import Any, cast

import pytest

from shopilot.db.connection import connect
from shopilot.db.sandbox import open_sandbox
from shopilot.qa.profile import load_profile
from shopilot.recommendations.service import (
    Context,
    Horizon,
    build_recommendations,
    rank,
)
from shopilot.semantic.model import FlatTable, SalesSet, SemanticModel
from shopilot.semantic.views import build_views

Row = tuple[str, date, str, str, int, str, str | None]
"""(order id, day, channel, product, amount, status, customer)"""

START, END = date(2026, 6, 1), date(2026, 9, 5)
BASE_PRODUCTS = [f"Món {i}" for i in range(1, 7)]
MODEL = SemanticModel(
    sales_sets=(
        SalesSet(
            id="sales",
            default_channel="Cửa hàng",
            flat=FlatTable(
                table="t_sales",
                event_time="Ngày",
                record_id="Mã đơn",
                status="Trạng thái",
                channel="Kênh",
                customer="Khách",
                product="Món",
                quantity="SL",
                amount="Thành tiền",
            ),
        ),
    )
)


def days(start: date, end: date) -> Iterable[date]:
    day = start
    while day <= end:
        yield day
        day += timedelta(days=1)


class Data:
    def __init__(self, start: date = START, end: date = END) -> None:
        self.rows: list[Row] = []
        for day in days(start, end):
            for product in BASE_PRODUCTS:
                self.add(day, product, 100_000)

    def add(
        self,
        day: date,
        product: str,
        amount: int,
        *,
        channel: str = "Cửa hàng",
        status: str = "completed",
        customer: str | None = None,
    ) -> "Data":
        self.rows.append(
            (f"O{len(self.rows) + 1}", day, channel, product, amount, status, customer)
        )
        return self

    def build(self, path: Path) -> Path:
        path.parent.mkdir(parents=True, exist_ok=True)
        connection = connect(path)
        connection.execute(
            'CREATE TABLE t_sales (_row_id BIGINT, "Mã đơn" VARCHAR, "Ngày" DATE, '
            '"Kênh" VARCHAR, "Món" VARCHAR, "SL" BIGINT, "Thành tiền" BIGINT, '
            '"Trạng thái" VARCHAR, "Khách" VARCHAR)'
        )
        connection.executemany(
            "INSERT INTO t_sales VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)",
            [(i, *row) for i, row in enumerate(self.rows, start=1)],
        )
        build_views(connection, MODEL)
        connection.close()
        return path


def run(tmp_path: Path, data: Data, horizon: Horizon = "month") -> dict[str, Any]:
    path = data.build(tmp_path / "ws" / "warehouse.duckdb")
    connection = open_sandbox(path)
    try:
        return build_recommendations(connection, load_profile(connection), horizon)
    finally:
        connection.close()


def signals(body: dict[str, Any]) -> set[tuple[str, str]]:
    return {(item["signal"], item["title"]) for item in body["items"]}


def fired(body: dict[str, Any], signal: str) -> list[dict[str, Any]]:
    return [item for item in body["items"] if item["signal"] == signal]


def test_quiet_data_has_no_recommendation(tmp_path: Path) -> None:
    body = run(tmp_path, Data())
    assert body["items"] == []
    assert body["dataEndsAt"] == "2026-09-05"
    assert body["emptyReason"] == (
        "Doanh thu và đơn hàng 3 tháng gần nhất chưa có thay đổi đáng chú ý."
    )


# Rising product: up ≥ 30% vs. last month and ≥ 5% of revenue (08/2026 base: 18.600.000đ).
@pytest.mark.parametrize(
    ("july", "august", "fires"),
    [
        (1_000_000, 1_300_000, True),  # +30%, 6,5% of revenue
        (1_000_000, 1_290_000, False),  # +29%
        (500_000, 1_000_000, True),  # 1.000.000 / 19.600.000 = 5,1%
        (450_000, 900_000, False),  # 900.000 / 19.500.000 = 4,6%
    ],
)
def test_rising_product(tmp_path: Path, july: int, august: int, fires: bool) -> None:
    data = Data().add(date(2026, 7, 10), "Mới", july).add(date(2026, 8, 10), "Mới", august)
    items = fired(run(tmp_path, data), "product_rising")
    assert bool(items) is fires
    if fires:
        item = items[0]
        assert item["area"] == "restock"
        assert item["title"] == "Chuẩn bị thêm Mới cho tháng 9"
        assert item["impactVnd"] == august - july
        assert [e["value"] for e in item["evidence"]] == [july, august]
        assert item["assumptions"] == ["Nhu cầu tháng 9/2026 giữ mức tháng 8/2026."]


# Declining product: revenue down ≥ 25% for two consecutive months.
@pytest.mark.parametrize(
    ("june", "july", "august", "fires"),
    [
        (1_000_000, 750_000, 562_500, True),
        (1_000_000, 760_000, 500_000, False),  # −24% in July
        (1_000_000, 700_000, 530_000, False),  # −24,3% in August
    ],
)
def test_declining_product(tmp_path: Path, june: int, july: int, august: int, fires: bool) -> None:
    data = Data()
    for month, amount in ((6, june), (7, july), (8, august)):
        data.add(date(2026, month, 10), "Giảm", amount)
    items = fired(run(tmp_path, data), "product_declining")
    assert bool(items) is fires
    if fires:
        assert "Doanh thu Giảm giảm 2 tháng liên tiếp: −25,0% rồi −25,0%." in items[0]["finding"]


# Slow mover: no sales in the last 30 days, sold before that (anchor 05/09/2026).
@pytest.mark.parametrize(
    ("last_sale", "fires"), [(date(2026, 8, 6), True), (date(2026, 8, 7), False)]
)
def test_slow_mover(tmp_path: Path, last_sale: date, fires: bool) -> None:
    data = Data().add(date(2026, 6, 15), "Cũ", 50_000).add(last_sale, "Cũ", 50_000)
    items = fired(run(tmp_path, data), "slow_mover")
    assert bool(items) is fires
    if fires:
        assert items[0]["title"] == "Cũ không bán được 30 ngày"
        assert items[0]["finding"].endswith("Cũ không có đơn nào từ 07/08/2026 đến 05/09/2026.")


# Few-product dependence: top 3 ≥ 60% of revenue (06–08/2026 base: 55.200.000đ).
@pytest.mark.parametrize(("amount", "fires"), [(27_600_000, True), (27_500_000, False)])
def test_concentration(tmp_path: Path, amount: int, fires: bool) -> None:
    data = Data()
    for name in ("A", "B", "C"):
        data.add(date(2026, 8, 20), name, amount)
    assert bool(fired(run(tmp_path, data), "concentration")) is fires


# Many small orders: ≥ 35% of orders below 50% of AOV (base: 552 orders of 100.000đ).
@pytest.mark.parametrize(("count", "fires"), [(298, True), (297, False)])
def test_small_orders(tmp_path: Path, count: int, fires: bool) -> None:
    data = Data()
    for i in range(count):
        data.add(date(2026, 6, 1) + timedelta(days=i % 90), "Nhỏ", 10_000)
    assert bool(fired(run(tmp_path, data), "small_orders")) is fires


# Strong weekday: best weekday ≥ 30% above the worst.
@pytest.mark.parametrize(("extra", "fires"), [(2_000_000, True), (0, False)])
def test_strong_weekday(tmp_path: Path, extra: int, fires: bool) -> None:
    data = Data()
    for day in days(date(2026, 6, 1), date(2026, 8, 31)):
        if day.isoweekday() == 6 and extra:
            data.add(day, "Cuối tuần", extra)
    items = fired(run(tmp_path, data), "strong_weekday")
    assert bool(items) is fires
    if fires:
        assert items[0]["finding"].startswith("Thứ Bảy có doanh thu cao gấp")


# Channel shift: a channel's share changes ≥ 10 points vs. last month (08/2026: 18.600.000đ).
@pytest.mark.parametrize(("grab", "fires"), [(2_070_000, True), (2_060_000, False)])
def test_channel_shift(tmp_path: Path, grab: int, fires: bool) -> None:
    data = Data().add(date(2026, 8, 15), "Món 1", grab, channel="GrabFood")
    titles = {item["title"] for item in fired(run(tmp_path, data), "channel_shift")}
    expected: set[str] = (
        {"Tỷ trọng Cửa hàng đang giảm", "GrabFood đang tăng tỷ trọng"} if fires else set()
    )
    assert titles == expected


def test_percent_evidence_matches_the_finding(tmp_path: Path) -> None:
    # Cửa hàng 08/2026: 18.600.000 / 21.921.700 = 84,8474% → "84,8%", not 84,85 → "84,9%".
    data = Data().add(date(2026, 8, 15), "Món 1", 3_321_700, channel="GrabFood")
    store = next(
        item
        for item in fired(run(tmp_path, data), "channel_shift")
        if item["title"] == "Tỷ trọng Cửa hàng đang giảm"
    )
    assert "xuống 84,8% (08/2026)" in store["finding"]
    assert [e["value"] for e in store["evidence"]] == [100.0, 84.8]


# High returns: a product's return rate ≥ 2× the average, with ≥ 20 orders.
@pytest.mark.parametrize(
    ("product", "returns", "fires"),
    [("Món 1", 2, True), ("Hiếm", 10, False)],  # "Hiếm": 10 completed + 10 returned < 20 orders
)
def test_high_returns(tmp_path: Path, product: str, returns: int, fires: bool) -> None:
    data = Data()
    if product == "Hiếm":
        for i in range(9):
            data.add(date(2026, 7, 1) + timedelta(days=i), product, 100_000)
    for i in range(returns):
        data.add(date(2026, 7, 1) + timedelta(days=i), product, 100_000, status="returned")
    items = fired(run(tmp_path, data), "high_returns")
    assert bool(items) is fires
    if fires:
        assert items[0]["title"] == "Xem lại chất lượng Món 1"


# Returning customers: share of revenue from customers with ≥ 2 orders (a finding).
def test_returning_customers(tmp_path: Path) -> None:
    data = Data()
    data.add(date(2026, 7, 1), "Món 1", 300_000, customer="KH1")
    data.add(date(2026, 7, 2), "Món 1", 100_000, customer="KH1")
    data.add(date(2026, 7, 3), "Món 1", 100_000, customer="KH2")
    items = fired(run(tmp_path, data), "returning_customers")
    assert items[0]["finding"].startswith("Khách có từ 2 đơn trở lên mang về 80,0% doanh thu")
    assert items[0]["area"] == "customer"


# Upcoming peak season: same month last year ≥ 50% above the monthly average, ≤ 45 days away.
# 1 order of 100.000đ a day; the 12 full months before 14/09/2026 are 09/2025–08/2026, the 11
# other than 10/2025 have 334 days = 33.400.000đ, so 10/2025 needs ≥ 33.400.000 / 7 = 4.771.429đ
# (12·X ≥ 1,5·(33.400.000 + X)), i.e. 3.100.000đ + 1.671.429đ.
@pytest.mark.parametrize(
    ("end", "extra", "fires"),
    [
        (date(2026, 9, 14), 1_672_000, True),  # 10/2026 starts in 17 days
        (date(2026, 9, 14), 1_670_000, False),
        (date(2026, 8, 14), 3_000_000, False),  # 01/10/2026 is 48 days away
    ],
)
def test_seasonal_peak(tmp_path: Path, end: date, extra: int, fires: bool) -> None:
    data = Data.__new__(Data)
    data.rows = []
    for day in days(date(2025, 2, 1), end):
        data.add(day, "Món 1", 100_000)
    data.add(date(2025, 10, 15), "Món 2", extra)
    items = fired(run(tmp_path, data), "seasonal_peak")
    assert bool(items) is fires
    if fires:
        assert items[0]["title"] == "Chuẩn bị cho mùa cao điểm tháng 10/2026"
        assert items[0]["impactVnd"] is not None


# ── horizons, confidence, ranking ──


def test_day_horizon_compares_the_last_7_days(tmp_path: Path) -> None:
    data = Data().add(date(2026, 9, 3), "Món 1", 1_000_000, channel="GrabFood")
    body = run(tmp_path, data, "day")
    assert ("channel_shift", "GrabFood đang tăng tỷ trọng") in signals(body)
    shift = fired(body, "channel_shift")[0]
    assert "(30/08–05/09/2026)" in shift["finding"]


def test_year_needs_12_full_months(tmp_path: Path) -> None:
    body = run(tmp_path, Data(), "year")
    assert body["available"] is False
    assert body["unavailableReason"] == (
        "Dữ liệu hiện có 3 tháng đầy đủ; cần ít nhất 12 tháng để so sánh với cùng kỳ năm ngoái."
    )


def test_month_needs_3_full_months(tmp_path: Path) -> None:
    body = run(tmp_path, Data(start=date(2026, 7, 1)))
    assert body["items"] == []
    assert body["emptyReason"] == "Cần ít nhất 3 tháng dữ liệu đầy đủ để phân tích theo tháng."


@pytest.mark.parametrize(
    ("orders", "months", "seasonal", "expected"),
    [
        (29, 12, False, "low"),  # < 30 related orders
        (30, 12, False, "medium"),
        (100, 3, False, "high"),  # ≥ 100 orders and ≥ 3 months
        (100, 2, False, "medium"),
        (99, 12, False, "medium"),
        (500, 11, True, "low"),  # seasonal with < 12 months
        (500, 12, True, "high"),
    ],
)
def test_confidence(orders: int, months: int, seasonal: bool, expected: str) -> None:
    # Full months 01/2026 … (months), data until the 5th of the next month.
    end = date(2026 + months // 12, months % 12 + 1, 5)
    ctx = Context(cast(Any, None), cast(Any, None), date(2026, 1, 1), end, "month")
    assert len(ctx.full_months) == months
    assert ctx.confidence(orders, seasonal=seasonal) == expected


def test_low_confidence_findings_say_early_signal(tmp_path: Path) -> None:
    data = Data().add(date(2026, 6, 15), "Cũ", 50_000).add(date(2026, 8, 1), "Cũ", 50_000)
    item = fired(run(tmp_path, data), "slow_mover")[0]
    assert item["confidence"] == "low"
    assert item["finding"].startswith("Tín hiệu sớm, chưa đủ để kết luận — Cũ không có đơn")


def test_rank_by_impact_then_confidence_and_at_most_10() -> None:
    def item(impact: int | None, confidence: str) -> dict[str, Any]:
        return {"impactVnd": impact, "confidence": confidence}

    items = [item(None, "high"), item(5, "low"), item(None, "low"), item(9, "medium")]
    assert rank(items) == [item(9, "medium"), item(5, "low"), item(None, "high"), item(None, "low")]
    assert len(rank([item(None, "high")] * 12)) == 10
