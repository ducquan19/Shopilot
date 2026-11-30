from collections.abc import Iterator, Sequence
from datetime import date
from pathlib import Path

import pytest

from shopilot.db.connection import DuckDBConnection, connect
from shopilot.semantic.metrics import (
    METRICS,
    Dimension,
    MetricCode,
    channels_without_cost_query,
    metric_query,
    orders_with_extra_amount_query,
    period_filter,
)
from shopilot.semantic.model import FlatTable, LineTable, OrderTable, SalesSet, SemanticModel
from shopilot.semantic.views import build_views, order_amount_is_total

AUGUST = period_filter(date(2026, 8, 1), date(2026, 8, 31))
SEPTEMBER = period_filter(date(2026, 9, 1), date(2026, 9, 30))

SETUP = """
CREATE TABLE t_orders (_row_id BIGINT, "Mã hóa đơn" VARCHAR, "Thời gian" DATE, "Mã KH" VARCHAR,
  "Tổng sau giảm giá" BIGINT, "Trạng thái" VARCHAR);
INSERT INTO t_orders VALUES
  (1, 'O1', '2026-08-01', 'KH1', 105000, 'completed'),
  (2, 'O2', '2026-08-01', 'KH2', 45000, 'cancelled'),
  (3, ' O3', '2026-08-02', 'KH1', 45000, 'completed'),
  (4, 'O4', '2026-09-01', 'KH3', 60000, 'completed');
CREATE TABLE t_lines (_row_id BIGINT, "Mã hóa đơn" VARCHAR, "Tên hàng" VARCHAR,
  "Số lượng" BIGINT, "Thành tiền" BIGINT, "Giá vốn" BIGINT);
INSERT INTO t_lines VALUES
  (1, 'O1', 'Trà sữa (M)', 1, 45000, 13000),
  (2, 'O1', 'TRÀ SỮA (L)', 1, 45000, 15000),
  (3, 'O2', 'Trà sữa (M)', 1, 45000, 13000),
  (4, 'O3 ', 'Cà phê (M)', 2, 50000, 7000),
  (5, 'O4', 'Trà sữa (M)', 1, 40000, 13000),
  (6, 'ORPHAN', 'X', 1, 99999, 1);
CREATE TABLE t_online (_row_id BIGINT, "Order ID" VARCHAR, "Created Time" TIMESTAMP,
  "Order Status" VARCHAR, "Product Name" VARCHAR, "Quantity" BIGINT, "Subtotal" BIGINT,
  "Kênh" VARCHAR);
INSERT INTO t_online VALUES
  (1, 'A1', '2026-08-03 10:00:00', 'completed', 'tra sua size L', 1, 53000, 'GrabFood'),
  (2, 'A1', '2026-08-03 10:00:00', 'completed', 'Bạc xỉu (M)', 1, 33500, 'GrabFood'),
  (3, 'A2', '2026-08-03 11:00:00', 'completed', 'tra sua size L', 2, 106000, 'ShopeeFood'),
  (4, 'A3', '2026-08-04 09:00:00', 'cancelled', 'Bạc xỉu (M)', 1, 33500, 'GrabFood');
CREATE TABLE t_shopee (_row_id BIGINT, "Mã đơn" VARCHAR, "Ngày" DATE, "Tên SP" VARCHAR,
  "SL" BIGINT, "Giá" BIGINT, "Tổng đơn" BIGINT);
INSERT INTO t_shopee VALUES
  (1, 'S1', '2026-08-05', 'Áo thun', 1, 40000, 100000),
  (2, 'S1', '2026-08-05', 'Quần jean', 1, 50000, 100000);
CREATE TABLE t_fb (_row_id BIGINT, "Ngày" DATE, "Món" VARCHAR, "Thành tiền" BIGINT);
INSERT INTO t_fb VALUES (1, '2026-08-06', 'trà đào', 30000), (2, '2026-08-07', 'trà đào', 20000);
CREATE TABLE t_aliases (alias VARCHAR, product VARCHAR);
INSERT INTO t_aliases VALUES ('tra sua size L', 'Trà sữa (L)'), ('TRÀ SỮA (L)', 'Trà sữa (L)');
"""

MODEL = SemanticModel(
    sales_sets=(
        SalesSet(
            id="pos",
            default_channel="Cửa hàng",
            orders=OrderTable(
                table="t_orders",
                record_id="Mã hóa đơn",
                event_time="Thời gian",
                amount="Tổng sau giảm giá",
                status="Trạng thái",
                customer="Mã KH",
                excluded_gaps=(15000,),
            ),
            lines=(
                LineTable(
                    table="t_lines",
                    record_id="Mã hóa đơn",
                    product="Tên hàng",
                    quantity="Số lượng",
                    amount="Thành tiền",
                    cost="Giá vốn",
                ),
            ),
        ),
        SalesSet(
            id="online",
            default_channel="Giao hàng online",
            flat=FlatTable(
                table="t_online",
                event_time="Created Time",
                record_id="Order ID",
                status="Order Status",
                channel="Kênh",
                product="Product Name",
                quantity="Quantity",
                amount="Subtotal",
            ),
        ),
        SalesSet(
            id="shopee",
            default_channel="Shopee",
            flat=FlatTable(
                table="t_shopee",
                event_time="Ngày",
                record_id="Mã đơn",
                product="Tên SP",
                quantity="SL",
                unit_price="Giá",
                amount="Tổng đơn",
                amount_is_order_total=True,
            ),
        ),
        SalesSet(
            id="fb",
            default_channel="Facebook",
            flat=FlatTable(table="t_fb", event_time="Ngày", product="Món", amount="Thành tiền"),
        ),
    ),
    product_aliases_table="t_aliases",
)


@pytest.fixture
def db(tmp_path: Path) -> Iterator[DuckDBConnection]:
    connection = connect(tmp_path / "workspace.duckdb")
    connection.execute(SETUP)
    build_views(connection, MODEL)
    yield connection
    connection.close()


def _rows(
    db: DuckDBConnection,
    code: MetricCode,
    where: str = "TRUE",
    dimensions: Sequence[Dimension] = (),
    line_filter: bool = False,
) -> list[tuple[object, ...]]:
    sql = metric_query(code, where=where, dimensions=dimensions, line_filter=line_filter)
    return [tuple(row) for row in db.execute(sql).fetchall()]


def _pairs(rows: list[tuple[object, ...]]) -> dict[object, object]:
    return {row[0]: row[1] for row in rows}


def _value(db: DuckDBConnection, code: MetricCode, where: str = "TRUE") -> object:
    return _rows(db, code, where)[0][0]


@pytest.mark.parametrize(
    ("code", "where", "expected"),
    [
        # POS 90.000 (fee excluded) + 45.000 (discount kept) + online 192.500 + Shopee 100.000
        # (order total once) + Facebook 50.000.
        ("revenue", AUGUST, 477_500),
        ("revenue", SEPTEMBER, 60_000),
        ("order_count", AUGUST, 7),
        ("units_sold", AUGUST, 10),
        ("aov", AUGUST, 477_500 / 7),
        ("cancel_rate", AUGUST, 100 * 2 / 9),
        ("return_rate", AUGUST, 0.0),
        ("customer_count", "TRUE", 2),
        ("repeat_rate", "TRUE", 50.0),
        ("gross_profit", AUGUST, (90_000 - 28_000) + (50_000 - 14_000)),
    ],
    ids=[
        "6-revenue-order-level",
        "6-revenue-partial-gap-kept",
        "6-order-count",
        "6-units-sold",
        "6-aov",
        "6-cancel-rate",
        "6-return-rate",
        "6-customer-count",
        "6-repeat-rate",
        "6-gross-profit-only-with-cost",
    ],
)
def test_metric_table(db: DuckDBConnection, code: MetricCode, where: str, expected: float) -> None:
    value = _value(db, code, where)
    assert isinstance(value, (int, float))
    assert value == pytest.approx(expected)


def test_revenue_by_product_uses_line_amounts_and_product_groups(db: DuckDBConnection) -> None:
    rows = _pairs(_rows(db, "revenue", AUGUST, ("product",)))
    # POS line 45.000 + online 53.000 + 106.000, merged through the aliases table.
    assert rows["Trà sữa (L)"] == 204_000
    assert rows["Trà sữa (M)"] == 45_000  # the cancelled order O2 is left out
    assert rows["Áo thun"] == 40_000  # Shopee line = quantity × unit price
    assert "X" not in rows  # a line without an order is not in the metrics


def test_revenue_by_channel_uses_channel_column_or_source_name(db: DuckDBConnection) -> None:
    rows = _pairs(_rows(db, "revenue", AUGUST, ("channel",)))
    assert rows == {
        "Cửa hàng": 135_000,
        "Facebook": 50_000,
        "GrabFood": 86_500,
        "Shopee": 100_000,
        "ShopeeFood": 106_000,
    }


def test_monthly_revenue_dimension(db: DuckDBConnection) -> None:
    assert _rows(db, "revenue", dimensions=("month",)) == [
        ("2026-08", 477_500),
        ("2026-09", 60_000),
    ]


def test_product_filter_switches_to_line_level(db: DuckDBConnection) -> None:
    where = f"{AUGUST} AND product = 'Trà sữa (L)'"
    assert _rows(db, "order_count", where, line_filter=True) == [(3,)]


def test_channels_without_cost_are_listed(db: DuckDBConnection) -> None:
    rows = [row[0] for row in db.execute(channels_without_cost_query(AUGUST)).fetchall()]
    assert rows == ["Facebook", "GrabFood", "Shopee", "ShopeeFood"]


def test_orders_with_amounts_no_line_carries(db: DuckDBConnection) -> None:
    assert db.execute(orders_with_extra_amount_query(AUGUST)).fetchone() == (0,)
    assert db.execute(orders_with_extra_amount_query(SEPTEMBER)).fetchone() == (1,)


def test_order_level_amount_detection(db: DuckDBConnection) -> None:
    assert order_amount_is_total(db, "t_shopee", "Mã đơn", "Tổng đơn") is True
    assert order_amount_is_total(db, "t_online", "Order ID", "Subtotal") is False


def test_empty_model_still_creates_typed_views(tmp_path: Path) -> None:
    connection = connect(tmp_path / "empty.duckdb")
    try:
        build_views(connection, SemanticModel())
        assert connection.execute(metric_query("revenue")).fetchall() == [(0,)]
        assert connection.execute(metric_query("units_sold")).fetchall() == [(0,)]
    finally:
        connection.close()


def test_every_metric_has_a_vietnamese_label_and_definition() -> None:
    assert len(METRICS) == 9
    assert all(metric.label and metric.definition for metric in METRICS.values())


def test_sales_set_needs_exactly_one_kind() -> None:
    with pytest.raises(ValueError):
        SalesSet(id="x", default_channel="x")


def test_extra_amount_note_with_a_product_filter(db: DuckDBConnection) -> None:
    where = f"{SEPTEMBER} AND product = 'Trà sữa (M)'"
    query = orders_with_extra_amount_query(where, line_filter=True)
    assert db.execute(query).fetchone() == (1,)
    other = orders_with_extra_amount_query(f"{SEPTEMBER} AND product = 'X'", line_filter=True)
    assert db.execute(other).fetchone() == (0,)
