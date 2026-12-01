"""RefreshCatalog (SHP-009): catalog tables → relationships → semantic model → views."""

import json
from collections.abc import Sequence
from pathlib import Path

import pytest

from shopilot.catalog.semantic import (
    build_semantic_model,
    detect_relationships,
    load_catalog,
    refresh_catalog,
)
from shopilot.db.connection import DuckDBConnection, connect
from shopilot.importing.roles import column_set_fingerprint
from shopilot.importing.store import ensure_import_schema
from shopilot.semantic.metrics import Dimension, metric_query
from shopilot.semantic.model import AppliedRule

ORDER_COLUMNS = ("Mã hóa đơn", "Thời gian", "Trạng thái", "Tổng sau giảm giá")
ORDER_ROLES = {
    "Mã hóa đơn": "record_id",
    "Thời gian": "event_time",
    "Trạng thái": "status",
    "Tổng sau giảm giá": "amount",
}
LINE_COLUMNS = ("Mã hóa đơn", "Tên hàng", "Số lượng", "Thành tiền")
LINE_ROLES = {
    "Mã hóa đơn": "record_id",
    "Tên hàng": "product",
    "Số lượng": "quantity",
    "Thành tiền": "amount",
}


def add_table(
    connection: DuckDBConnection,
    table_id: str,
    name: str,
    columns: Sequence[str],
    roles: dict[str, str],
    rows: Sequence[Sequence[object]],
    *,
    kind: str = "transaction",
    source: str = "Cửa hàng",
) -> None:
    physical = f"t_{table_id}"
    definitions = ", ".join(f'"{column}" VARCHAR' for column in columns)
    connection.execute(f'CREATE TABLE "{physical}" ({definitions}, "_row_id" BIGINT)')
    if rows:
        placeholders = ", ".join("?" for _ in range(len(columns) + 1))
        connection.executemany(
            f'INSERT INTO "{physical}" VALUES ({placeholders})',
            [[*row, index] for index, row in enumerate(rows, start=1)],
        )
    connection.execute(
        "INSERT INTO meta.catalog_tables VALUES (?, ?, ?, ?, ?, ?, ?::JSON, ?::JSON)",
        [
            table_id,
            name,
            source,
            kind,
            physical,
            len(rows),
            json.dumps(list(columns), ensure_ascii=False),
            json.dumps(roles, ensure_ascii=False),
        ],
    )


def add_rule(
    connection: DuckDBConnection, rule_type: str, key: str, option: str, file: str
) -> None:
    connection.execute(
        "INSERT INTO meta.workspace_rules VALUES (?, ?, ?, 'b1', ?)", [rule_type, key, option, file]
    )


def orders(n: int = 20, *, gap: int = 0) -> list[list[object]]:
    """n completed orders on 01/08/2026: lines worth 50.000đ, order total 50.000đ + gap."""
    return [[f"HD{i}", "2026-08-01 09:00", "completed", str(50_000 + gap)] for i in range(n)]


def lines(ids: Sequence[str]) -> list[list[object]]:
    return [[record_id, "Trà sữa", "1", "50000"] for record_id in ids]


@pytest.fixture
def db(tmp_path: Path) -> DuckDBConnection:
    connection = connect(tmp_path / "warehouse.duckdb")
    ensure_import_schema(connection)
    return connection


def revenue(connection: DuckDBConnection, dimensions: Sequence[Dimension] = ()) -> object:
    rows = connection.execute(metric_query("revenue", dimensions=dimensions)).fetchall()
    return rows if dimensions else rows[0][0]


def test_lines_link_to_their_orders_and_views_use_order_amounts(db: DuckDBConnection) -> None:
    add_table(db, "o", "Cửa hàng - DanhSachHoaDon", ORDER_COLUMNS, ORDER_ROLES, orders(gap=15_000))
    add_table(
        db,
        "l",
        "Cửa hàng - ChiTiet",
        LINE_COLUMNS,
        LINE_ROLES,
        lines([f"HD{i}" for i in range(20)]),
    )
    model = refresh_catalog(db)
    [sales_set] = model.sales_sets
    assert sales_set.orders is not None and sales_set.orders.table == "t_o"
    assert [line.table for line in sales_set.lines] == ["t_l"]
    assert sales_set.default_channel == "Cửa hàng"
    assert model.table_labels == {"t_o": "Cửa hàng - DanhSachHoaDon", "t_l": "Cửa hàng - ChiTiet"}
    assert db.execute("SELECT * FROM meta.relationships").fetchall() == [
        ("l", "Mã hóa đơn", "o", "Mã hóa đơn", 1.0)
    ]
    # ADR-0006: totals from the order table, products from the line table.
    assert revenue(db) == 20 * 65_000
    assert revenue(db, ["product"]) == [("Trà sữa", 20 * 50_000)]


@pytest.mark.parametrize(("matched", "linked"), [(19, True), (18, False)])
def test_a_line_table_links_at_95_percent_overlap(
    db: DuckDBConnection, matched: int, linked: bool
) -> None:
    ids = [f"HD{i}" for i in range(matched)] + [f"X{i}" for i in range(20 - matched)]
    add_table(db, "o", "Đơn", ORDER_COLUMNS, ORDER_ROLES, orders())
    add_table(db, "l", "Chi tiết", LINE_COLUMNS, LINE_ROLES, lines(ids))
    links = detect_relationships(db, load_catalog(db))
    assert bool(links) is linked
    model = build_semantic_model(db)
    [sales_set] = model.sales_sets  # an unlinked line table without time is not sales
    assert bool(sales_set.lines) is linked


def test_flat_tables_reference_tables_and_tables_without_time(db: DuckDBConnection) -> None:
    flat_columns = ("Mã đơn", "Ngày giờ", "Kênh", "Món", "Thành tiền", "Trạng thái")
    flat_roles = {
        "Mã đơn": "record_id",
        "Ngày giờ": "event_time",
        "Kênh": "channel",
        "Món": "product",
        "Thành tiền": "amount",
        "Trạng thái": "status",
    }
    add_table(
        db,
        "online",
        "Giao hàng online - don-hang-online",
        flat_columns,
        flat_roles,
        [
            ["ONL1", "2026-08-02 10:00", "GrabFood", "Trà sữa", "40000", "completed"],
            ["ONL1", "2026-08-02 10:00", "GrabFood", "Bánh", "20000", "completed"],
        ],
        source="Giao hàng online",
    )
    add_table(
        db,
        "cash",
        "Cửa hàng - SoQuy",
        ("Mã phiếu", "Thời gian", "Giá trị"),
        {"Thời gian": "event_time", "Giá trị": "amount"},
        [["PAY1", "2026-08-02", "999999"]],
        kind="reference",
    )
    add_table(db, "products", "Danh sách SP", ("Tên hàng",), {"Tên hàng": "product"}, [["Trà sữa"]])
    model = refresh_catalog(db)
    [sales_set] = model.sales_sets
    assert sales_set.flat is not None and sales_set.flat.table == "t_online"
    assert sales_set.flat.amount_is_order_total is False
    assert revenue(db) == 60_000
    assert revenue(db, ["channel"]) == [("GrabFood", 60_000)]


def test_a_flat_amount_repeated_on_every_line_is_the_order_total(db: DuckDBConnection) -> None:
    columns = ("Mã đơn", "Ngày", "Món", "Tổng đơn")
    roles = {"Mã đơn": "record_id", "Ngày": "event_time", "Món": "product", "Tổng đơn": "amount"}
    rows = [["A", "2026-08-01", "Trà", "90000"], ["A", "2026-08-01", "Bánh", "90000"]]
    add_table(db, "f", "Đơn hàng", columns, roles, rows)
    [sales_set] = refresh_catalog(db).sales_sets
    assert sales_set.flat is not None and sales_set.flat.amount_is_order_total is True
    assert revenue(db) == 90_000


@pytest.mark.parametrize(("option", "total"), [("exclude", 20 * 50_000), ("include", 20 * 65_000)])
def test_order_amount_gap_rule(db: DuckDBConnection, option: str, total: int) -> None:
    add_table(db, "o", "Cửa hàng - DanhSachHoaDon", ORDER_COLUMNS, ORDER_ROLES, orders(gap=15_000))
    add_table(db, "l", "Chi tiết", LINE_COLUMNS, LINE_ROLES, lines([f"HD{i}" for i in range(20)]))
    fingerprint = column_set_fingerprint(list(ORDER_COLUMNS))
    add_rule(db, "order_amount_gap", f"{fingerprint}:15000", option, "DanhSachHoaDon.xlsx")
    model = refresh_catalog(db)
    order_table = model.sales_sets[0].orders
    assert order_table is not None
    assert order_table.excluded_gaps == ((15_000,) if option == "exclude" else ())
    [rule] = order_table.rules
    assert rule.subject == "Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon)"
    assert rule.affects == ("order_amount",)
    assert revenue(db) == total


def test_rules_are_attached_to_the_tables_they_change(db: DuckDBConnection) -> None:
    add_table(db, "o", "Đơn", ORDER_COLUMNS, ORDER_ROLES, orders())
    add_table(db, "l", "Chi tiết", LINE_COLUMNS, LINE_ROLES, lines([f"HD{i}" for i in range(20)]))
    line_fingerprint = column_set_fingerprint(list(LINE_COLUMNS))
    order_fingerprint = column_set_fingerprint(list(ORDER_COLUMNS))
    add_rule(db, "duplicate_rows", line_fingerprint, "drop", "ChiTiet_1.xlsx")
    add_rule(db, "date_order", f"{order_fingerprint}:Thời gian", "dmy", "HoaDon.xlsx")
    add_rule(db, "unknown_status", "đang giao dịch", "pending", "HoaDon.xlsx")
    add_rule(db, "table_purpose", order_fingerprint, "sales", "HoaDon.xlsx")
    [sales_set] = refresh_catalog(db).sales_sets
    assert sales_set.orders is not None
    assert [(r.subject, r.option_label, r.affects) for r in sales_set.orders.rules] == [
        (
            'Thứ tự ngày tháng trong cột "Thời gian" (HoaDon)',
            "Ngày trước, tháng sau (31/01)",
            ("event_date",),
        ),
        ('Trạng thái "đang giao dịch"', "Đang chờ", ("status",)),
    ]
    assert [r.subject for r in sales_set.lines[0].rules] == ["Dòng giống hệt nhau trong ChiTiet_1"]
    assert all(isinstance(r, AppliedRule) for r in sales_set.lines[0].rules)
    # The F08 trace reads the rules stored next to the views.
    assert db.execute("SELECT count(*) FROM meta.semantic_rules").fetchone() == (3,)


def test_refresh_without_sales_tables_builds_empty_views(db: DuckDBConnection) -> None:
    model = refresh_catalog(db)
    assert model.sales_sets == ()
    assert db.execute("SELECT count(*) FROM v_orders").fetchone() == (0,)
    assert db.execute("SELECT count(*) FROM v_tx").fetchone() == (0,)
