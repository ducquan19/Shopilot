"""Vietnamese retail calendar used by EDA and feature engineering (ADR-0009).

Dates are local (`Asia/Ho_Chi_Minh`) calendar days. Events:

- Tết Nguyên Đán (lunar new year, table below): the 14 days before ("trước Tết"), the holiday
  week (day 0–6, "nghỉ Tết") and the 7 days after ("sau Tết").
- Double days ("ngày đôi": 9/9, 10/10, 11/11, 12/12…), the e-commerce sale days.
- Pay period ("kỳ lương"): day ≥ 25 or ≤ 5 of the month.
- Fixed public holidays: 1/1, 30/4, 1/5, 2/9.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from functools import lru_cache

import numpy as np
import numpy.typing as npt

TET: dict[int, date] = {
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
PUBLIC_HOLIDAYS: frozenset[tuple[int, int]] = frozenset({(1, 1), (4, 30), (5, 1), (9, 2)})
PRE_TET_DAYS = 14
TET_HOLIDAY_DAYS = 7
POST_TET_DAYS = 7


@dataclass(frozen=True)
class Event:
    code: str
    label: str
    short: str
    """For sentences: "ngày đôi", "tuần nghỉ Tết"."""


EVENTS: tuple[Event, ...] = (
    Event("double_day", "Ngày đôi (9/9, 10/10, 11/11, 12/12…)", "ngày đôi"),
    Event("payday", "Kỳ lương (từ ngày 25 đến ngày 5)", "kỳ lương (ngày 25 đến ngày 5)"),
    Event("pre_tet", "14 ngày trước Tết", "14 ngày trước Tết"),
    Event("tet_holiday", "Tuần nghỉ Tết", "tuần nghỉ Tết"),
    Event("post_tet", "7 ngày sau Tết", "7 ngày sau Tết"),
    Event("public_holiday", "Ngày lễ (1/1, 30/4, 1/5, 2/9)", "ngày lễ"),
)
EVENT_LABELS: dict[str, str] = {event.code: event.label for event in EVENTS}
EVENT_SHORT: dict[str, str] = {event.code: event.short for event in EVENTS}


def tet_offset(day: date) -> int | None:
    """Days from the nearest Tết (negative before it); None outside the table."""
    best: int | None = None
    for tet in TET.values():
        offset = (day - tet).days
        if best is None or abs(offset) < abs(best):
            best = offset
    return best


def events_of(day: date) -> dict[str, bool]:
    offset = tet_offset(day)
    return {
        "double_day": day.day == day.month and day.month >= 2,
        "payday": day.day >= 25 or day.day <= 5,
        "pre_tet": offset is not None and -PRE_TET_DAYS <= offset < 0,
        "tet_holiday": offset is not None and 0 <= offset < TET_HOLIDAY_DAYS,
        "post_tet": offset is not None
        and TET_HOLIDAY_DAYS <= offset < TET_HOLIDAY_DAYS + POST_TET_DAYS,
        "public_holiday": (day.month, day.day) in PUBLIC_HOLIDAYS,
    }


@lru_cache(maxsize=8192)
def _event_row(day: date) -> tuple[float, ...]:
    flags = events_of(day)
    return tuple(1.0 if flags[event.code] else 0.0 for event in EVENTS)


def event_matrix(days: list[date]) -> npt.NDArray[np.float64]:
    """One 0/1 column per event in `EVENTS` order, one row per day."""
    if not days:
        return np.zeros((0, len(EVENTS)), dtype=np.float64)
    return np.array([_event_row(day) for day in days], dtype=np.float64)


def upcoming(code: str, after: date, days: int) -> list[date]:
    """Days of event `code` in the `days` days after `after`."""
    found: list[date] = []
    for step in range(1, days + 1):
        day = after + timedelta(days=step)
        if events_of(day)[code]:
            found.append(day)
    return found
