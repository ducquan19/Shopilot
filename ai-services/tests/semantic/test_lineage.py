from dataclasses import replace
from pathlib import Path

from shopilot.db.connection import connect
from shopilot.semantic.model import AppliedRule, SemanticModel
from shopilot.semantic.views import build_views
from tests.semantic.test_views_metrics import MODEL, SETUP

FEE_RULE = AppliedRule(
    "rule-fee",
    "Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon)",
    "Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu",
    affects=("order_amount",),
)


def labelled_model() -> SemanticModel:
    pos = MODEL.sales_sets[0]
    assert pos.orders is not None
    pos = replace(pos, orders=replace(pos.orders, rules=(FEE_RULE,)))
    return replace(
        MODEL,
        sales_sets=(pos, *MODEL.sales_sets[1:]),
        table_labels={"t_orders": "Cửa hàng - DanhSachHoaDon", "t_lines": "Cửa hàng - ChiTiet"},
    )


def test_lineage_maps_view_columns_to_original_columns(tmp_path: Path) -> None:
    connection = connect(tmp_path / "w.duckdb")
    try:
        connection.execute(SETUP)
        build_views(connection, labelled_model())
        rows = connection.execute(
            "SELECT view, row_table, view_column, origin_table, origin_label, origin_column "
            "FROM meta.semantic_lineage WHERE row_table = 't_lines' ORDER BY view_column"
        ).fetchall()
        mapping = {(r[2], r[3]): (r[4], r[5]) for r in rows}
        # A line row takes its date and status from the order table (ADR-0006).
        assert mapping[("event_date", "t_orders")] == ("Cửa hàng - DanhSachHoaDon", "Thời gian")
        assert mapping[("status", "t_orders")] == ("Cửa hàng - DanhSachHoaDon", "Trạng thái")
        assert mapping[("line_amount", "t_lines")] == ("Cửa hàng - ChiTiet", "Thành tiền")
        assert mapping[("cost", "t_lines")] == ("Cửa hàng - ChiTiet", "Giá vốn")
        shopee = connection.execute(
            "SELECT view_column, origin_column FROM meta.semantic_lineage "
            "WHERE row_table = 't_shopee' AND view = 'v_tx' AND view_column = 'line_amount' "
            "ORDER BY origin_column"
        ).fetchall()
        assert shopee == [("line_amount", "Giá"), ("line_amount", "SL")]  # quantity × price
        rules = connection.execute("SELECT * FROM meta.semantic_rules").fetchall()
        assert rules == [
            ("t_orders", FEE_RULE.id, FEE_RULE.subject, FEE_RULE.option_label, "order_amount")
        ]
    finally:
        connection.close()


def test_meta_tables_do_not_make_the_workspace_non_empty(tmp_path: Path) -> None:
    connection = connect(tmp_path / "w.duckdb")
    try:
        build_views(connection, SemanticModel())
        count = connection.execute(
            "SELECT count(*) FROM information_schema.tables "
            "WHERE table_schema = 'main' AND table_type = 'BASE TABLE'"
        ).fetchone()
        assert count == (0,)
    finally:
        connection.close()
