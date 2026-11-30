"""Score one answer against its expected result (specs/domains.md §10).

Correct = the expected kind, the right period(s), and every expected number within 0.1 % (or
1đ) of a number in the answer text or its table. Percentages are compared after rounding to one
decimal, as they are displayed. No-data questions are correct when the answer reports not found.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any

_NUMBER = re.compile(r"(\d+(?:[.,]\d+)*)(?:\s*(triệu|tr)\b)?", re.IGNORECASE)
RELATIVE_TOLERANCE = 0.001
ABSOLUTE_TOLERANCE = 1.0
PERCENT_TOLERANCE = 0.05


@dataclass
class Score:
    correct: bool
    reasons: list[str] = field(default_factory=list[str])


def _fold(text: str) -> str:
    plain = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D"))
    return " ".join("".join(c for c in plain if unicodedata.category(c) != "Mn").casefold().split())


def numbers_in_text(text: str) -> list[float]:
    found: list[float] = []
    for digits, unit in _NUMBER.findall(text):
        normalized = digits.replace(".", "").replace(",", ".")
        try:
            value = float(normalized)
        except ValueError:
            continue
        found.append(value * 1_000_000 if unit else value)
    return found


def _rows(answer: dict[str, Any]) -> list[dict[str, Any]]:
    visual = answer.get("visual") or {}
    data = visual.get("data") or {}
    rows = data.get("rows") or []
    return [row for row in rows if isinstance(row, dict)]


def numbers_in_answer(answer: dict[str, Any]) -> list[float]:
    values = numbers_in_text(str(answer.get("text", "")))
    for row in _rows(answer):
        values += [
            float(v)
            for v in row.values()
            if isinstance(v, (int, float)) and not isinstance(v, bool)
        ]
    return values


def _matches(expected: float, actual: float, kind: str) -> bool:
    if kind == "percent":
        return (
            abs(round(expected, 1) - actual) <= PERCENT_TOLERANCE
            or abs(expected - actual) <= PERCENT_TOLERANCE
        )
    return abs(expected - actual) <= max(ABSOLUTE_TOLERANCE, RELATIVE_TOLERANCE * abs(expected))


def _period(answer: dict[str, Any], index: int) -> dict[str, Any] | None:
    trace = answer.get("trace") or {}
    periods = trace.get("periods") or []
    return periods[index] if len(periods) > index and isinstance(periods[index], dict) else None


def score(expected: dict[str, Any], answer: dict[str, Any]) -> Score:
    reasons: list[str] = []
    kind = answer.get("kind")
    if kind not in expected["kinds"]:
        return Score(False, [f"kind {kind} (expected {'/'.join(expected['kinds'])})"])
    if kind != "answer":
        return Score(True)
    for key, index in (("period", 0), ("comparePeriod", 1)):
        want = expected.get(key)
        if not want:
            continue
        got = _period(answer, index)
        if got is None or (got.get("start"), got.get("end")) != (want["start"], want["end"]):
            shown = f"{got.get('start')}..{got.get('end')}" if got else "none"
            reasons.append(f"{key} {shown} (expected {want['start']}..{want['end']})")
    numbers = numbers_in_answer(answer)
    for value in expected.get("values", []):
        if not any(_matches(float(value), n, expected.get("valueKind", "number")) for n in numbers):
            reasons.append(f"value {value} not in the answer")
    top = expected.get("top")
    if top:
        rows = _rows(answer)
        first = next(iter(rows[0].values()), None) if rows else None
        in_table = first is not None and _fold(str(first)) == _fold(top)
        in_text = not rows and _fold(top) in _fold(str(answer.get("text", "")))
        if not (in_table or in_text):
            reasons.append(f"top item {first!r} (expected {top!r})")
    return Score(not reasons, reasons)
