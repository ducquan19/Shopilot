"""Anchor dates and time expressions (specs/domains.md §7).

This is the only place periods are computed (ADR-0005). The LLM returns a `TimeExpr`; it never
returns dates for relative expressions.
"""

from __future__ import annotations

import calendar
import unicodedata
from dataclasses import dataclass, replace
from datetime import date, timedelta
from typing import Literal

TimeExprKind = Literal[
    "today",
    "yesterday",
    "this_week",
    "last_week",
    "this_month",
    "last_month",
    "month",
    "this_quarter",
    "last_quarter",
    "quarter",
    "this_year",
    "last_year",
    "year",
    "last_n_days",
    "tet",
    "double_day",
    "date",
    "range",
    "all",
    "same_period_last_year",
]
AnchorRule = Literal["today", "explicit", "latest_data"]
RangeStatus = Literal["inside", "partly_outside", "outside"]

# First day of the Lunar New Year (Tết Nguyên Đán), Vietnam.
LUNAR_NEW_YEAR: dict[int, date] = {
    2022: date(2022, 2, 1),
    2023: date(2023, 1, 22),
    2024: date(2024, 2, 10),
    2025: date(2025, 1, 29),
    2026: date(2026, 2, 17),
    2027: date(2027, 2, 6),
    2028: date(2028, 1, 26),
    2029: date(2029, 2, 13),
    2030: date(2030, 2, 3),
}
TET_DAYS_BEFORE, TET_DAYS_AFTER = 14, 7
DOUBLE_DAY_MARGIN = 2
TODAY_WORDS = ("hôm nay", "hôm qua", "tính đến nay")


class TimeExprError(ValueError):
    """The expression lacks a parameter it needs, or names an impossible date."""


@dataclass(frozen=True)
class TimeExpr:
    kind: TimeExprKind
    label: str
    month: int | None = None
    quarter: int | None = None
    year: int | None = None
    n: int | None = None
    day: date | None = None
    start: date | None = None
    end: date | None = None


@dataclass(frozen=True)
class Period:
    label: str
    start: date
    end: date
    partial: bool


@dataclass(frozen=True)
class Anchor:
    date: date
    rule: AnchorRule
    data_ends_at: date | None = None


def _fold(text: str) -> str:
    return unicodedata.normalize("NFC", text).casefold()


def choose_anchor(
    question: str, *, today: date, data_end: date, explicit_date: date | None = None
) -> Anchor:
    """§7 anchor rules: 1 today-words → today; 2 a named date → that date; 3 latest data date."""
    folded = _fold(question)
    if any(word in folded for word in TODAY_WORDS):
        return Anchor(today, "today", data_end if data_end < today else None)
    if explicit_date is not None:
        return Anchor(explicit_date, "explicit")
    return Anchor(data_end, "latest_data")


def _month_end(year: int, month: int) -> date:
    return date(year, month, calendar.monthrange(year, month)[1])


def _clip(label: str, start: date, end: date, anchor: date) -> Period:
    """A period that contains the anchor ends at the anchor and is partial."""
    if start <= anchor < end:
        return Period(label, start, anchor, True)
    return Period(label, start, end, False)


def _quarter_start(year: int, quarter: int) -> date:
    return date(year, 3 * (quarter - 1) + 1, 1)


def _quarter_end(year: int, quarter: int) -> date:
    return _month_end(year, 3 * quarter)


def _require(value: int | None, name: str, expr: TimeExpr) -> int:
    if value is None:
        raise TimeExprError(f"{expr.kind} needs {name}")
    return value


def _tet_window(year: int) -> tuple[date, date]:
    if year not in LUNAR_NEW_YEAR:
        raise TimeExprError(f"no Lunar New Year date for {year}")
    first_day = LUNAR_NEW_YEAR[year]
    return first_day - timedelta(days=TET_DAYS_BEFORE), first_day + timedelta(days=TET_DAYS_AFTER)


def _double_day_window(year: int, month: int) -> tuple[date, date]:
    center = date(year, month, month)
    margin = timedelta(days=DOUBLE_DAY_MARGIN)
    return center - margin, center + margin


def _years_back(value: date, years: int = 1) -> date:
    try:
        return value.replace(year=value.year - years)
    except ValueError:  # 29/02 → 28/02
        return value.replace(year=value.year - years, day=28)


def resolve_period(
    expr: TimeExpr,
    anchor: date,
    *,
    data_start: date | None = None,
    reference: Period | None = None,
) -> Period:
    """Resolve a time expression against the anchor date (§7 table).

    `same_period_last_year` ("cùng kỳ năm ngoái") is the `reference` period moved back one year.
    """
    label = expr.label
    year = anchor.year
    match expr.kind:
        case "today":
            return Period(label, anchor, anchor, False)
        case "yesterday":
            day = anchor - timedelta(days=1)
            return Period(label, day, day, False)
        case "this_week":
            start = anchor - timedelta(days=anchor.weekday())
            return _clip(label, start, start + timedelta(days=6), anchor)
        case "last_week":
            start = anchor - timedelta(days=anchor.weekday() + 7)
            return Period(label, start, start + timedelta(days=6), False)
        case "this_month":
            return _clip(label, date(year, anchor.month, 1), _month_end(year, anchor.month), anchor)
        case "last_month":
            last = date(year, anchor.month, 1) - timedelta(days=1)
            return Period(label, date(last.year, last.month, 1), last, False)
        case "month":
            month = _require(expr.month, "month", expr)
            if not 1 <= month <= 12:
                raise TimeExprError(f"invalid month {month}")
            if expr.year is not None:
                month_year = expr.year
            else:
                month_year = year if month <= anchor.month else year - 1
            start = date(month_year, month, 1)
            return _clip(label, start, _month_end(month_year, month), anchor)
        case "this_quarter":
            quarter = (anchor.month - 1) // 3 + 1
            return _clip(label, _quarter_start(year, quarter), _quarter_end(year, quarter), anchor)
        case "last_quarter":
            quarter = (anchor.month - 1) // 3
            quarter_year = year if quarter else year - 1
            quarter = quarter or 4
            return Period(
                label,
                _quarter_start(quarter_year, quarter),
                _quarter_end(quarter_year, quarter),
                False,
            )
        case "quarter":
            quarter = _require(expr.quarter, "quarter", expr)
            if not 1 <= quarter <= 4:
                raise TimeExprError(f"invalid quarter {quarter}")
            current = (anchor.month - 1) // 3 + 1
            quarter_year = (
                expr.year if expr.year is not None else (year if quarter <= current else year - 1)
            )
            return _clip(
                label,
                _quarter_start(quarter_year, quarter),
                _quarter_end(quarter_year, quarter),
                anchor,
            )
        case "this_year":
            return _clip(label, date(year, 1, 1), date(year, 12, 31), anchor)
        case "last_year":
            return Period(label, date(year - 1, 1, 1), date(year - 1, 12, 31), False)
        case "year":
            target = _require(expr.year, "year", expr)
            return _clip(label, date(target, 1, 1), date(target, 12, 31), anchor)
        case "last_n_days":
            n = _require(expr.n, "n", expr)
            if n < 1:
                raise TimeExprError("n must be at least 1")
            return Period(label, anchor - timedelta(days=n - 1), anchor, False)
        case "tet":
            if expr.year is not None:
                start, end = _tet_window(expr.year)
            else:
                start, end = _tet_window(year)
                if start > anchor:
                    start, end = _tet_window(year - 1)
            return _clip(label, start, end, anchor)
        case "double_day":
            month = _require(expr.month, "month", expr)
            if month not in (11, 12):
                raise TimeExprError("double_day is 11.11 or 12.12")
            if expr.year is not None:
                start, end = _double_day_window(expr.year, month)
            else:
                start, end = _double_day_window(year, month)
                if start > anchor:
                    start, end = _double_day_window(year - 1, month)
            return _clip(label, start, end, anchor)
        case "date":
            if expr.day is None:
                raise TimeExprError("date needs day")
            return Period(label, expr.day, expr.day, False)
        case "range":
            if expr.start is None or expr.end is None or expr.start > expr.end:
                raise TimeExprError("range needs start <= end")
            return Period(label, expr.start, expr.end, False)
        case "all":
            if data_start is None:
                raise TimeExprError("all needs data_start")
            return Period(label, data_start, anchor, False)
        case "same_period_last_year":
            if reference is None:
                raise TimeExprError("same_period_last_year needs a reference period")
            return Period(
                label, _years_back(reference.start), _years_back(reference.end), reference.partial
            )


def align_to_partial(current: Period, previous: Period) -> Period:
    """§7: compare a partial period with a full one over the same number of days from the start."""
    if not current.partial or previous.partial:
        return previous
    length = (current.end - current.start).days
    end = min(previous.start + timedelta(days=length), previous.end)
    return replace(previous, end=end, partial=end < previous.end)


def range_status(period: Period, data_start: date, data_end: date) -> RangeStatus:
    """Whether a period lies within the data. `outside` must never be answered with 0."""
    if period.end < data_start or period.start > data_end:
        return "outside"
    if period.start < data_start or period.end > data_end:
        return "partly_outside"
    return "inside"


def format_vn_date(value: date) -> str:
    return value.strftime("%d/%m/%Y")


def outside_range_message(data_start: date, data_end: date) -> str:
    return f"dữ liệu chỉ có từ {format_vn_date(data_start)} đến {format_vn_date(data_end)}"
