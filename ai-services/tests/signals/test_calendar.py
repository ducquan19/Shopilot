"""Vietnamese calendar events (`signals/calendar.py`, ADR-0009): one row per rule."""

from __future__ import annotations

from datetime import date

import pytest

from shopilot.signals.calendar import EVENTS, event_matrix, events_of, tet_offset, upcoming


@pytest.mark.parametrize(
    ("day", "event", "expected"),
    [
        # Tết 2026 is 17/02/2026: 14 days before, the holiday week, the 7 days after.
        (date(2026, 2, 3), "pre_tet", True),
        (date(2026, 2, 2), "pre_tet", False),
        (date(2026, 2, 16), "pre_tet", True),
        (date(2026, 2, 17), "tet_holiday", True),
        (date(2026, 2, 23), "tet_holiday", True),
        (date(2026, 2, 24), "tet_holiday", False),
        (date(2026, 2, 24), "post_tet", True),
        (date(2026, 3, 2), "post_tet", True),
        (date(2026, 3, 3), "post_tet", False),
        # Double days from 2/2; 1/1 is a public holiday, not a sale day.
        (date(2026, 11, 11), "double_day", True),
        (date(2026, 9, 9), "double_day", True),
        (date(2026, 1, 1), "double_day", False),
        (date(2026, 11, 12), "double_day", False),
        # Pay period: day ≥ 25 or ≤ 5.
        (date(2026, 5, 25), "payday", True),
        (date(2026, 5, 5), "payday", True),
        (date(2026, 5, 6), "payday", False),
        (date(2026, 5, 24), "payday", False),
        # Fixed public holidays.
        (date(2026, 4, 30), "public_holiday", True),
        (date(2026, 5, 1), "public_holiday", True),
        (date(2026, 9, 2), "public_holiday", True),
        (date(2026, 1, 1), "public_holiday", True),
        (date(2026, 9, 3), "public_holiday", False),
    ],
)
def test_events(day: date, event: str, expected: bool) -> None:
    assert events_of(day)[event] is expected


def test_tet_offset_is_relative_to_the_nearest_tet() -> None:
    assert tet_offset(date(2025, 1, 29)) == 0
    assert tet_offset(date(2025, 1, 20)) == -9
    assert tet_offset(date(2026, 2, 20)) == 3


def test_event_matrix_has_one_column_per_event() -> None:
    matrix = event_matrix([date(2026, 11, 11), date(2026, 11, 12)])
    assert matrix.shape == (2, len(EVENTS))
    double_day = [e.code for e in EVENTS].index("double_day")
    assert matrix[:, double_day].tolist() == [1.0, 0.0]
    assert event_matrix([]).shape == (0, len(EVENTS))


def test_upcoming_lists_event_days_after_a_date() -> None:
    assert upcoming("double_day", date(2026, 9, 14), 30) == [date(2026, 10, 10)]
    assert upcoming("public_holiday", date(2026, 9, 14), 30) == []
