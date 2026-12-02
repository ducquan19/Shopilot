from datetime import date, datetime

import pytest

from shopilot.importing.normalize import (
    _STATUS_VALUES,  # pyright: ignore[reportPrivateUsage]
    _fold,  # pyright: ignore[reportPrivateUsage]
    infer_column_type,
    is_unparsed,
    normalize_table,
    normalize_value,
)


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
        ("90,000", 90_000),
        ("90.000đ", 90_000),
    ],
    ids=[
        "4-money-289k",
        "4-money-1tr2",
        "4-money-dot-grouping",
        "4-money-comma-grouping",
        "4-money-vnd-symbol",
        "4-money-comma-thousands-pos",
        "4-money-dot-thousands-dong",
    ],
)
def test_money_normalization_rules(raw: str, expected: int) -> None:
    assert normalize_value(raw, "money") == expected


_STATUS_TABLE: list[tuple[str, str]] = [
    ("Hoàn thành", "completed"),
    ("Hoàn tất", "completed"),
    ("xong", "completed"),
    ("Completed", "completed"),
    ("Đã hủy", "cancelled"),
    ("hủy", "cancelled"),
    ("hủy đơn", "cancelled"),
    ("Cancelled", "cancelled"),
    ("Trả hàng/Hoàn tiền", "returned"),
    ("trả hàng", "returned"),
    ("trả lại", "returned"),
    ("Hoàn trả", "returned"),
    ("Returned", "returned"),
    ("Chờ xử lý", "pending"),
    ("Đang xử lý", "pending"),
    ("Đang giao dịch", "pending"),
    ("Pending", "pending"),
]


@pytest.mark.parametrize(
    ("raw", "expected"),
    _STATUS_TABLE,
    ids=[f"4-status-{expected}-{raw}" for raw, expected in _STATUS_TABLE],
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


def test_unknown_status_values_are_preserved_and_counted_for_confirmation() -> None:
    table = normalize_table(
        name="orders",
        source_file="orders.csv",
        sheet_name=None,
        headers=["Order Status"],
        rows=[["On hold"], ["On hold"], ["Unknown status"]],
    )
    assert [row[0] for row in table.rows] == ["On hold", "On hold", "Unknown status"]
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


def test_status_lookup_ignores_case_and_surrounding_spaces() -> None:
    assert normalize_value("  XONG ", "status") == "completed"
    assert normalize_value("Hủy Đơn", "status") == "cancelled"


def test_date_column_mixing_text_dates_and_excel_serials() -> None:
    table = normalize_table(
        name="Hóa đơn",
        source_file="DanhSachHoaDon.xlsx",
        sheet_name="Sheet1",
        headers=["Thời gian"],
        rows=[["01/02/2025"], [45689.0], ["13/02/2025"]],
    )
    assert table.columns[0].inferred_type == "date"
    assert [row[0] for row in table.rows] == [
        date(2025, 2, 1),
        date(2025, 2, 1),
        date(2025, 2, 13),
    ]


# --- §4 Dates: every accepted form (SHP-038) ---------------------------------------------------

_DATE_FORMS: list[tuple[object, object]] = [
    ("1 thg 6 2025", date(2025, 6, 1)),
    ("01 Thg 06, 2025", date(2025, 6, 1)),
    ("1 tháng 6 2025", date(2025, 6, 1)),
    ("ngày 1 tháng 6 năm 2025", date(2025, 6, 1)),
    ("Thứ Hai, 02/06/2025", date(2025, 6, 2)),
    ("T2, 02/06/2025", date(2025, 6, 2)),
    ("Jun 1, 2025", date(2025, 6, 1)),
    ("1 June 2025", date(2025, 6, 1)),
    ("01-06-2025", date(2025, 6, 1)),
    ("01.06.2025", date(2025, 6, 1)),
    ("1/6/25", date(2025, 6, 1)),
    ("2025/06/01", date(2025, 6, 1)),
    ("2025-6-1", date(2025, 6, 1)),
    ("01/06/2025 14:30:15", datetime(2025, 6, 1, 14, 30, 15)),
    ("01/06/2025 2:30 PM", datetime(2025, 6, 1, 14, 30)),
    ("01/06/2025 02:30 CH", datetime(2025, 6, 1, 14, 30)),
    ("01/06/2025 12:05 SA", datetime(2025, 6, 1, 0, 5)),
    ("14:30 01/06/2025", datetime(2025, 6, 1, 14, 30)),
    ("1/6/2025 14h30", datetime(2025, 6, 1, 14, 30)),
    ("ngày 1 tháng 6 năm 2025 lúc 9h", datetime(2025, 6, 1, 9, 0)),
    ("2025-06-01T07:30:00Z", datetime(2025, 6, 1, 14, 30)),
    ("2025-06-01T14:30:00+07:00", datetime(2025, 6, 1, 14, 30)),
    ("45809", date(2025, 6, 1)),
    ("​01/06/2025 ", date(2025, 6, 1)),
    ("19/02/1967", date(1967, 2, 19)),
]


@pytest.mark.parametrize(("raw", "expected"), _DATE_FORMS, ids=[str(raw) for raw, _ in _DATE_FORMS])
def test_date_forms(raw: object, expected: object) -> None:
    assert normalize_value(raw, "date") == expected  # type: ignore[arg-type]


@pytest.mark.parametrize(
    "raw",
    ["Tổng cộng", "1.200.000", "090 123 4567", "12/2025", "32/01/2025", "01/06/2025 25:00", "3"],
)
def test_values_that_are_not_dates_are_kept(raw: str) -> None:
    assert normalize_value(raw, "date") == raw


# --- §4 Money ---------------------------------------------------------------------------------

_MONEY_FORMS: list[tuple[str, int]] = [
    ("1.200.000 VNĐ", 1_200_000),
    ("1.200.000 đồng", 1_200_000),
    ("₫1.200.000", 1_200_000),
    ("1 200 000", 1_200_000),
    ("1.200.000,00", 1_200_000),
    ("1,200,000.50", 1_200_001),
    ("(50.000)", -50_000),
    ("-50.000đ", -50_000),
    ("1,5 triệu", 1_500_000),
    ("2 triệu", 2_000_000),
    ("50 nghìn", 50_000),
    ("50 ngàn", 50_000),
    ("2k5", 2_500),
    ("1tr250", 1_250_000),
    ("1 tỷ", 1_000_000_000),
    ("90.5", 91),
]


@pytest.mark.parametrize(("raw", "expected"), _MONEY_FORMS, ids=[raw for raw, _ in _MONEY_FORMS])
def test_money_forms(raw: str, expected: int) -> None:
    assert normalize_value(raw, "money") == expected


def test_money_with_irregular_grouping_is_not_read() -> None:
    assert normalize_value("1.20.000", "money") == "1.20.000"


# --- §4 Numbers -------------------------------------------------------------------------------

_NUMBER_FORMS: list[tuple[object, object]] = [
    ("1,5", 1.5),
    (1.5, 1.5),
    ("2.0", 2),
    (2.0, 2),
    ("1.500", 1_500),
    ("3 cái", 3),
    ("2 sp", 2),
    ("-4", -4),
    ("0901234567", "0901234567"),
    ("00123", "00123"),
    ("+84901234567", "+84901234567"),
]


@pytest.mark.parametrize(
    ("raw", "expected"), _NUMBER_FORMS, ids=[str(raw) for raw, _ in _NUMBER_FORMS]
)
def test_number_forms(raw: object, expected: object) -> None:
    assert normalize_value(raw, "number") == expected


@pytest.mark.parametrize("raw", ["-", "--", "—", "N/A", "#N/A", "null", "  "])
@pytest.mark.parametrize("inferred_type", ["date", "money", "number"])
def test_placeholders_are_empty_in_parsed_columns(raw: str, inferred_type: str) -> None:
    assert normalize_value(raw, inferred_type) is None  # type: ignore[arg-type]


# --- §4 Status: more spellings ----------------------------------------------------------------

_STATUS_SPELLINGS: list[tuple[str, str]] = [
    ("Giao hàng thành công", "completed"),
    ("Đã giao", "completed"),
    ("Đã nhận hàng", "completed"),
    ("Đã thanh toán", "completed"),
    ("Delivered", "completed"),
    ("Hoan thanh", "completed"),
    ("Da huy", "cancelled"),
    ("HUỶ ĐƠN", "cancelled"),
    ("Hủy bỏ", "cancelled"),
    ("Hoàn hàng", "returned"),
    ("Trả hàng / Hoàn tiền", "returned"),
    ("Refunded", "returned"),
    ("Chờ lấy hàng", "pending"),
    ("Đang giao", "pending"),
    ("Đang vận chuyển", "pending"),
    ("Chưa thanh toán", "pending"),
]


@pytest.mark.parametrize(
    ("raw", "expected"), _STATUS_SPELLINGS, ids=[raw for raw, _ in _STATUS_SPELLINGS]
)
def test_status_spellings(raw: str, expected: str) -> None:
    assert normalize_value(raw, "status") == expected


def test_status_spellings_do_not_collide_after_folding() -> None:
    folded: dict[str, str] = {}
    for spelling, status in _STATUS_VALUES.items():
        key = _fold(spelling)
        assert folded.setdefault(key, status) == status, spelling


# --- §4 Text ----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("​Áo thun ", "Áo thun"),
        ('="00123"', "00123"),
        ("Cold  brew (L)", "Cold  brew (L)"),
    ],
    ids=["invisible-and-nbsp", "excel-text-wrapper", "inner-spacing-kept-for-product-merge"],
)
def test_text_cleaning(raw: str, expected: str) -> None:
    assert normalize_value(raw, "text") == expected


# --- §4 Column types --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("header", "values", "expected"),
    [
        ("Ngày bán", ["1 thg 6 2025", "2 thg 6 2025"], "date"),
        ("Ngày", [], "date"),
        ("Số ngày giao", [3, 5, 2], "number"),
        ("Thời gian giao (phút)", [30, 45], "number"),
        ("Giá", ["Liên hệ", "Liên hệ"], "text"),
        ("Điện thoại", ["0901234567", "0912345678"], "text"),
        ("Cột A", ["1 thg 6 2025", "2 thg 6 2025", "3 thg 6 2025"], "date"),
        ("Cột B", ["1,5 triệu", "200 nghìn"], "money"),
        ("Cột C", ["1,5", "2", "-"], "number"),
        ("Cột D", ["Da huy", "Hoan thanh"], "status"),
        ("Ngày", ["04/13/2026", "05/14/2026"], "date"),
    ],
)
def test_column_type_inference(header: str, values: list[object], expected: str) -> None:
    assert infer_column_type(header, values) == expected


def test_unparsed_cells_are_detected_only_in_parsed_columns() -> None:
    assert is_unparsed("khong-ro", "money")
    assert is_unparsed("Tổng cộng", "date")
    assert not is_unparsed("2025-06-01", "date")  # staged dates are reloaded as ISO text
    assert not is_unparsed("04/05/2026", "date")  # ambiguous order is `date_order`, not unreadable
    assert not is_unparsed("-", "number")
    assert not is_unparsed("khong-ro", "text")


def test_numeric_dates_with_any_separator_prove_day_first() -> None:
    table = normalize_table(
        name="orders",
        source_file="orders.csv",
        sheet_name=None,
        headers=["Ngày"],
        rows=[["04-05-2026"], ["13-05-2026"]],
    )
    assert [row[0] for row in table.rows] == [date(2026, 5, 4), date(2026, 5, 13)]
