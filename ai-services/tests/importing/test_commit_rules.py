from datetime import date

from shopilot.importing.commit import (
    _apply_cell_rules,  # pyright: ignore[reportPrivateUsage]
)
from shopilot.importing.models import RawColumn, RawTable
from shopilot.importing.roles import column_set_fingerprint


def _raw(rows: list[list[object]]) -> RawTable:
    return RawTable(
        name="orders",
        source_file="orders.csv",
        sheet_name=None,
        columns=[
            RawColumn("Mã đơn", "text"),
            RawColumn("Ngày giao", "date"),
            RawColumn("Thành tiền", "money"),
        ],
        rows=rows,
        unknown_status_counts={},
        default_status=None,
    )


_FINGERPRINT = column_set_fingerprint(["Mã đơn", "Ngày giao", "Thành tiền"])


def test_date_order_applies_to_every_date_column_not_only_event_time() -> None:
    raw = _raw([["A", "01/02/2026", 10]])
    rules = {("date_order", f"{_FINGERPRINT}:Ngày giao"): "mdy"}
    rows, dropped = _apply_cell_rules(raw, _FINGERPRINT, rules)
    assert rows == [["A", date(2026, 1, 2), 10]]
    assert dropped == 0


def test_unparsed_values_blank_empties_only_unreadable_cells() -> None:
    raw = _raw([["A", "2026-02-01", "khong-ro"], ["B", "Tổng cộng", 20]])
    rules = {
        ("unparsed_values", f"{_FINGERPRINT}:Thành tiền"): "blank",
        ("unparsed_values", f"{_FINGERPRINT}:Ngày giao"): "blank",
    }
    rows, dropped = _apply_cell_rules(raw, _FINGERPRINT, rules)
    assert rows == [["A", "2026-02-01", None], ["B", None, 20]]
    assert dropped == 0


def test_unparsed_values_drop_rows_removes_the_row() -> None:
    raw = _raw([["A", "2026-02-01", "khong-ro"], ["B", "2026-02-02", 20]])
    rules = {("unparsed_values", f"{_FINGERPRINT}:Thành tiền"): "drop_rows"}
    rows, dropped = _apply_cell_rules(raw, _FINGERPRINT, rules)
    assert rows == [["B", "2026-02-02", 20]]
    assert dropped == 1
