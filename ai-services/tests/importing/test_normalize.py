from datetime import date, datetime

import pytest

from shopilot.importing.normalize import normalize_table, normalize_value


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("15/11/2026", date(2026, 11, 15)),
        ("2026-11-15", date(2026, 11, 15)),
        (45976, date(2025, 11, 15)),
        ("15/11/2026 09:30", datetime(2026, 11, 15, 9, 30)),
        ("2026-11-15 09:30:45", datetime(2026, 11, 15, 9, 30, 45)),
    ],
    ids=[
        "4-date-dd-mm-yyyy",
        "4-date-iso",
        "4-date-excel-serial",
        "4-date-dmy-time",
        "4-date-iso-time",
    ],
)
def test_date_normalization_rules(raw: object, expected: object) -> None:
    assert normalize_value(raw, "date") == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("289k", 289_000),
        ("1tr2", 1_200_000),
        ("1.200.000đ", 1_200_000),
        ("1,200,000 VND", 1_200_000),
        ("₫ 50.000", 50_000),
    ],
    ids=[
        "4-money-289k",
        "4-money-1tr2",
        "4-money-dot-grouping",
        "4-money-comma-grouping",
        "4-money-vnd-symbol",
    ],
)
def test_money_normalization_rules(raw: str, expected: int) -> None:
    assert normalize_value(raw, "money") == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Hoàn thành", "completed"),
        ("Completed", "completed"),
        ("Đã hủy", "cancelled"),
        ("Cancelled", "cancelled"),
        ("Trả hàng/Hoàn tiền", "returned"),
        ("Returned", "returned"),
        ("Đang xử lý", "pending"),
        ("Pending", "pending"),
    ],
    ids=[
        "4-status-vi-completed",
        "4-status-en-completed",
        "4-status-vi-cancelled",
        "4-status-en-cancelled",
        "4-status-vi-returned",
        "4-status-en-returned",
        "4-status-vi-pending",
        "4-status-en-pending",
    ],
)
def test_status_normalization_rules(raw: str, expected: str) -> None:
    assert normalize_value(raw, "status") == expected


def test_ambiguous_dates_use_column_wide_evidence() -> None:
    table = normalize_table(
        name="orders",
        source_file="orders.csv",
        sheet_name=None,
        headers=["Date"],
        rows=[["04/05/2026"], ["13/05/2026"]],
    )
    assert [row[0] for row in table.rows] == [date(2026, 5, 4), date(2026, 5, 13)]


def test_date_column_can_prove_month_first() -> None:
    table = normalize_table(
        name="orders",
        source_file="orders.csv",
        sheet_name=None,
        headers=["Date"],
        rows=[["04/13/2026"], ["05/14/2026"]],
    )
    assert [row[0] for row in table.rows] == [date(2026, 4, 13), date(2026, 5, 14)]


def test_unconvertible_money_value_is_preserved() -> None:
    assert normalize_value("không phải tiền", "money") == "không phải tiền"


def test_unknown_status_values_are_completed_and_counted() -> None:
    table = normalize_table(
        name="orders",
        source_file="orders.csv",
        sheet_name=None,
        headers=["Order Status"],
        rows=[["On hold"], ["On hold"], ["Unknown status"]],
    )
    assert [row[0] for row in table.rows] == ["completed", "completed", "completed"]
    assert table.unknown_status_counts == {"Order Status": {"On hold": 2, "Unknown status": 1}}


def test_empty_status_values_count_as_completed() -> None:
    table = normalize_table(
        name="orders",
        source_file="orders.csv",
        sheet_name=None,
        headers=["Status"],
        rows=[[None], [""], ["Pending"]],
    )
    assert [row[0] for row in table.rows] == ["completed", "completed", "pending"]
    assert table.unknown_status_counts == {}


def test_table_without_status_column_defaults_rows_to_completed() -> None:
    table = normalize_table(
        name="sales",
        source_file="sales.csv",
        sheet_name=None,
        headers=["Product"],
        rows=[["Áo dài"], ["Áo khoác"]],
    )
    assert table.default_status == "completed"


def test_mixed_money_column_keeps_values_that_do_not_convert() -> None:
    table = normalize_table(
        name="sales",
        source_file="sales.csv",
        sheet_name=None,
        headers=["Thành tiền"],
        rows=[["289k"], ["không rõ"], ["1tr2"]],
    )
    assert table.columns[0].inferred_type == "money"
    assert [row[0] for row in table.rows] == [289_000, "không rõ", 1_200_000]


def test_text_normalization_only_trims_and_normalizes_unicode() -> None:
    assert normalize_value("  bán hàng  ", "text") == "bán hàng"
