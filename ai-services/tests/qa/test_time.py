from datetime import date

import pytest

from shopilot.qa.time import (
    Period,
    TimeExpr,
    TimeExprError,
    align_to_partial,
    choose_anchor,
    outside_range_message,
    range_status,
    resolve_period,
)

ANCHOR = date(2026, 11, 15)  # the example anchor of specs/domains.md §7

# One row per row of the §7 table (example anchor 15/11/2026), plus the edge rows each implies.
_TABLE: list[tuple[str, TimeExpr, date, date, bool]] = [
    ("tháng này", TimeExpr("this_month", "tháng này"), date(2026, 11, 1), ANCHOR, True),
    (
        "tháng vừa rồi",
        TimeExpr("last_month", "tháng vừa rồi"),
        date(2026, 10, 1),
        date(2026, 10, 31),
        False,
    ),
    (
        "tháng trước",
        TimeExpr("last_month", "tháng trước"),
        date(2026, 10, 1),
        date(2026, 10, 31),
        False,
    ),
    ("tháng 2", TimeExpr("month", "tháng 2", month=2), date(2026, 2, 1), date(2026, 2, 28), False),
    (
        "tháng 12 không năm",
        TimeExpr("month", "tháng 12", month=12),
        date(2025, 12, 1),
        date(2025, 12, 31),
        False,
    ),
    (
        "tháng 11 không năm",
        TimeExpr("month", "tháng 11", month=11),
        date(2026, 11, 1),
        ANCHOR,
        True,
    ),
    (
        "tháng 2/2025",
        TimeExpr("month", "tháng 2/2025", month=2, year=2025),
        date(2025, 2, 1),
        date(2025, 2, 28),
        False,
    ),
    ("tuần này", TimeExpr("this_week", "tuần này"), date(2026, 11, 9), ANCHOR, False),
    (
        "tuần trước",
        TimeExpr("last_week", "tuần trước"),
        date(2026, 11, 2),
        date(2026, 11, 8),
        False,
    ),
    ("quý này", TimeExpr("this_quarter", "quý này"), date(2026, 10, 1), ANCHOR, True),
    (
        "quý trước",
        TimeExpr("last_quarter", "quý trước"),
        date(2026, 7, 1),
        date(2026, 9, 30),
        False,
    ),
    ("quý 1", TimeExpr("quarter", "quý 1", quarter=1), date(2026, 1, 1), date(2026, 3, 31), False),
    ("năm nay", TimeExpr("this_year", "năm nay"), date(2026, 1, 1), ANCHOR, True),
    ("năm ngoái", TimeExpr("last_year", "năm ngoái"), date(2025, 1, 1), date(2025, 12, 31), False),
    (
        "năm 2025",
        TimeExpr("year", "năm 2025", year=2025),
        date(2025, 1, 1),
        date(2025, 12, 31),
        False,
    ),
    ("7 ngày qua", TimeExpr("last_n_days", "7 ngày qua", n=7), date(2026, 11, 9), ANCHOR, False),
    (
        "30 ngày qua",
        TimeExpr("last_n_days", "30 ngày qua", n=30),
        date(2026, 10, 17),
        ANCHOR,
        False,
    ),
    ("dịp Tết", TimeExpr("tet", "dịp Tết"), date(2026, 2, 3), date(2026, 2, 24), False),
    (
        "Tết 2025",
        TimeExpr("tet", "Tết 2025", year=2025),
        date(2025, 1, 15),
        date(2025, 2, 5),
        False,
    ),
    (
        "dịp 11.11",
        TimeExpr("double_day", "dịp 11.11", month=11),
        date(2026, 11, 9),
        date(2026, 11, 13),
        False,
    ),
    (
        "dịp 12.12",
        TimeExpr("double_day", "dịp 12.12", month=12),
        date(2025, 12, 10),
        date(2025, 12, 14),
        False,
    ),
    ("hôm nay", TimeExpr("today", "hôm nay"), ANCHOR, ANCHOR, False),
    ("hôm qua", TimeExpr("yesterday", "hôm qua"), date(2026, 11, 14), date(2026, 11, 14), False),
    (
        "ngày 01/11/2026",
        TimeExpr("date", "ngày 01/11/2026", day=date(2026, 11, 1)),
        date(2026, 11, 1),
        date(2026, 11, 1),
        False,
    ),
]


@pytest.mark.parametrize(
    ("expr", "start", "end", "partial"),
    [row[1:] for row in _TABLE],
    ids=[f"7-{row[0]}" for row in _TABLE],
)
def test_time_expression_table(expr: TimeExpr, start: date, end: date, partial: bool) -> None:
    assert resolve_period(expr, ANCHOR) == Period(expr.label, start, end, partial)


def test_this_week_is_partial_before_sunday() -> None:
    period = resolve_period(TimeExpr("this_week", "tuần này"), date(2026, 11, 12))
    assert (period.start, period.end, period.partial) == (
        date(2026, 11, 9),
        date(2026, 11, 12),
        True,
    )


def test_last_quarter_in_the_first_quarter_is_q4_of_last_year() -> None:
    period = resolve_period(TimeExpr("last_quarter", "quý trước"), date(2026, 2, 10))
    assert (period.start, period.end) == (date(2025, 10, 1), date(2025, 12, 31))


def test_last_month_in_january_is_december() -> None:
    period = resolve_period(TimeExpr("last_month", "tháng trước"), date(2026, 1, 5))
    assert (period.start, period.end) == (date(2025, 12, 1), date(2025, 12, 31))


def test_tet_window_containing_the_anchor_is_partial() -> None:
    period = resolve_period(TimeExpr("tet", "dịp Tết"), date(2026, 2, 10))
    assert (period.start, period.end, period.partial) == (date(2026, 2, 3), date(2026, 2, 10), True)


def test_all_covers_data_start_to_anchor() -> None:
    period = resolve_period(TimeExpr("all", "toàn bộ"), ANCHOR, data_start=date(2025, 2, 1))
    assert (period.start, period.end) == (date(2025, 2, 1), ANCHOR)


@pytest.mark.parametrize(
    "expr",
    [
        TimeExpr("month", "tháng"),
        TimeExpr("month", "tháng 13", month=13),
        TimeExpr("last_n_days", "0 ngày", n=0),
        TimeExpr("double_day", "10.10", month=10),
        TimeExpr("all", "toàn bộ"),
        TimeExpr("range", "x", start=date(2026, 2, 1), end=date(2026, 1, 1)),
        TimeExpr("tet", "Tết 2040", year=2040),
    ],
)
def test_invalid_expressions_raise(expr: TimeExpr) -> None:
    with pytest.raises(TimeExprError):
        resolve_period(expr, ANCHOR)


@pytest.mark.parametrize(
    ("question", "explicit", "expected_date", "rule", "data_ends_at"),
    [
        ("Doanh thu hôm nay?", None, date(2026, 11, 30), "today", date(2026, 9, 14)),
        ("Hôm qua bán được bao nhiêu", None, date(2026, 11, 30), "today", date(2026, 9, 14)),
        ("Tính đến nay có bao nhiêu đơn", None, date(2026, 11, 30), "today", date(2026, 9, 14)),
        ("Doanh thu ngày 01/09/2026", date(2026, 9, 1), date(2026, 9, 1), "explicit", None),
        ("Tháng vừa rồi doanh thu bao nhiêu?", None, date(2026, 9, 14), "latest_data", None),
    ],
    ids=[
        "7-anchor-1-hom-nay",
        "7-anchor-1-hom-qua",
        "7-anchor-1-tinh-den-nay",
        "7-anchor-2",
        "7-anchor-3",
    ],
)
def test_anchor_rules(
    question: str,
    explicit: date | None,
    expected_date: date,
    rule: str,
    data_ends_at: date | None,
) -> None:
    anchor = choose_anchor(
        question, today=date(2026, 11, 30), data_end=date(2026, 9, 14), explicit_date=explicit
    )
    assert (anchor.date, anchor.rule, anchor.data_ends_at) == (expected_date, rule, data_ends_at)


def test_partial_month_is_compared_with_the_same_days_of_last_month() -> None:
    current = resolve_period(TimeExpr("this_month", "tháng này"), ANCHOR)
    previous = resolve_period(TimeExpr("last_month", "tháng trước"), ANCHOR)
    aligned = align_to_partial(current, previous)
    assert (aligned.start, aligned.end, aligned.partial) == (
        date(2026, 10, 1),
        date(2026, 10, 15),
        True,
    )
    assert align_to_partial(previous, current) == current


@pytest.mark.parametrize(
    ("start", "end", "status"),
    [
        (date(2026, 1, 1), date(2026, 1, 31), "inside"),
        (date(2024, 12, 1), date(2024, 12, 31), "outside"),
        (date(2026, 9, 1), date(2026, 9, 30), "partly_outside"),
    ],
    ids=["7-range-inside", "7-range-outside-not-zero", "7-range-partly-outside"],
)
def test_range_status(start: date, end: date, status: str) -> None:
    period = Period("x", start, end, False)
    assert range_status(period, date(2025, 2, 1), date(2026, 9, 14)) == status


def test_outside_range_message_uses_vietnamese_dates() -> None:
    assert (
        outside_range_message(date(2025, 2, 1), date(2026, 9, 14))
        == "dữ liệu chỉ có từ 01/02/2025 đến 14/09/2026"
    )


def test_same_period_last_year_moves_the_reference_back_one_year() -> None:
    reference = resolve_period(TimeExpr("this_month", "tháng này"), ANCHOR)
    period = resolve_period(
        TimeExpr("same_period_last_year", "cùng kỳ năm ngoái"), ANCHOR, reference=reference
    )
    assert (period.start, period.end, period.partial) == (
        date(2025, 11, 1),
        date(2025, 11, 15),
        True,
    )
    leap = Period("x", date(2028, 2, 1), date(2028, 2, 29), False)
    shifted = resolve_period(TimeExpr("same_period_last_year", "cùng kỳ"), ANCHOR, reference=leap)
    assert shifted.end == date(2027, 2, 28)
    with pytest.raises(TimeExprError):
        resolve_period(TimeExpr("same_period_last_year", "cùng kỳ"), ANCHOR)
