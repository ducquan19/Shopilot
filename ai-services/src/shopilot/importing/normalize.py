"""Column type inference and safe value normalization for imported tables."""

import math
import re
import unicodedata
from collections.abc import Callable, Sequence
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Literal

from shopilot.importing.models import RawColumn, RawTable

InferredType = Literal["date", "money", "number", "status", "text"]

_DATE_HEADER = re.compile(r"(date|time|ngày|thời gian)", re.IGNORECASE)
_MONEY_HEADER = re.compile(
    r"(amount|money|price|cost|revenue|subtotal|vnd|giá|tiền|doanh thu|thành tiền)",
    re.IGNORECASE,
)
_STATUS_HEADER = re.compile(r"(status|trạng thái)", re.IGNORECASE)
_SLASH_DATE = re.compile(r"^\s*(\d{1,2})/(\d{1,2})/(\d{4})(.*)$")
_ISO_DATE = re.compile(r"^\s*\d{4}-\d{1,2}-\d{1,2}(?:[T\s].*)?$")
_MONEY_SUFFIX = re.compile(r"^([+-]?\d+(?:[.,]\d+)?)\s*(k|tr)\s*(\d*)$", re.IGNORECASE)
_GROUPED_MONEY = re.compile(r"^[+-]?\d{1,3}(?:[,.]\d{3})+$")

_STATUS_VALUES: dict[str, str] = {
    "completed": "completed",
    "complete": "completed",
    "done": "completed",
    "hoàn thành": "completed",
    "hoàn tất": "completed",
    "đã hoàn thành": "completed",
    "xong": "completed",
    "cancelled": "cancelled",
    "canceled": "cancelled",
    "cancel": "cancelled",
    "đã hủy": "cancelled",
    "đã huỷ": "cancelled",
    "hủy": "cancelled",
    "huỷ": "cancelled",
    "hủy đơn": "cancelled",
    "huỷ đơn": "cancelled",
    "returned": "returned",
    "return": "returned",
    "trả hàng/hoàn tiền": "returned",
    "trả hàng": "returned",
    "hoàn tiền": "returned",
    "trả lại": "returned",
    "hoàn trả": "returned",
    "pending": "pending",
    "processing": "pending",
    "chờ xử lý": "pending",
    "đang xử lý": "pending",
    "chờ xác nhận": "pending",
    "đang giao dịch": "pending",
}


def _normalized_key(value: str) -> str:
    return unicodedata.normalize("NFC", value).strip().casefold()


def _parse_money(value: object) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float, Decimal)):
        if isinstance(value, float) and not math.isfinite(value):
            return None
        try:
            return int(Decimal(str(value)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
        except InvalidOperation:
            return None
    if not isinstance(value, str):
        return None

    text = unicodedata.normalize("NFC", value).strip()
    if not text:
        return None
    text = re.sub(r"(?:₫|đ|vnd)", "", text, flags=re.IGNORECASE).strip()

    suffix = _MONEY_SUFFIX.fullmatch(text)
    if suffix is not None:
        base_text, unit, fraction = suffix.groups()
        base_text = base_text.replace(",", ".")
        try:
            base = Decimal(base_text)
            if unit.casefold() == "tr" and fraction:
                # "1tr2" is one point two million, not 1.2 VND.
                base += Decimal(f"0.{fraction}")
            multiplier = Decimal(1_000 if unit.casefold() == "k" else 1_000_000)
            return int((base * multiplier).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
        except InvalidOperation:
            return None

    if _GROUPED_MONEY.fullmatch(text):
        text = text.replace(",", "").replace(".", "")
    elif "," in text and "." not in text:
        if text.count(",") > 1:
            text = text.replace(",", "")
        elif re.fullmatch(r"[+-]?\d{1,3},\d{3}", text):
            text = text.replace(",", "")
        else:
            text = text.replace(",", ".")
    elif "." in text:
        # Per §4, dots are thousands separators for VND.
        text = text.replace(".", "")

    if not re.fullmatch(r"[+-]?\d+(?:\.\d+)?", text):
        return None
    try:
        return int(Decimal(text).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    except InvalidOperation:
        return None


def _parse_date(value: object, *, day_first: bool = True) -> date | datetime | None:
    if isinstance(value, datetime):
        return value
    if isinstance(value, date):
        return value
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        if not math.isfinite(float(value)) or not 0 <= float(value) <= 2_958_465:
            return None
        result = datetime(1899, 12, 30) + timedelta(days=float(value))
        return result if result.time() != datetime.min.time() else result.date()
    if not isinstance(value, str):
        return None
    text = value.strip()
    if not text:
        return None

    if _ISO_DATE.fullmatch(text):
        try:
            parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
            return parsed.date() if "T" not in text and " " not in text else parsed
        except ValueError:
            return None

    match = _SLASH_DATE.fullmatch(text)
    if match is None:
        return None
    first, second, year, time_text = match.groups()
    first_number, second_number = int(first), int(second)
    day, month = (first_number, second_number) if day_first else (second_number, first_number)
    try:
        parsed_date = date(int(year), month, day)
    except ValueError:
        return None
    time_text = time_text.strip()
    if not time_text:
        return parsed_date
    time_text = time_text.lstrip("T ")
    for format_string in ("%H:%M:%S", "%H:%M"):
        try:
            parsed_time = datetime.strptime(time_text, format_string).time()
            return datetime.combine(parsed_date, parsed_time)
        except ValueError:
            continue
    return None


def _day_first_for_column(values: list[object]) -> bool | None:
    first_exceeds_twelve = False
    second_exceeds_twelve = False
    for value in values:
        if not isinstance(value, str):
            continue
        match = _SLASH_DATE.fullmatch(value)
        if match is None:
            continue
        first, second = int(match.group(1)), int(match.group(2))
        first_exceeds_twelve |= first > 12
        second_exceeds_twelve |= second > 12
    if first_exceeds_twelve:
        return True
    if second_exceeds_twelve:
        return False
    return None


def _non_empty(values: list[object]) -> list[object]:
    return [value for value in values if value is not None and value != ""]


def _ratio_matches(values: list[object], predicate: Callable[[object], bool]) -> bool:
    if not values:
        return False
    matches = sum(1 for value in values if predicate(value))
    return matches / len(values) >= 0.6


def infer_column_type(name: str, values: list[object]) -> InferredType:
    candidates = _non_empty(values)
    if _STATUS_HEADER.search(name):
        return "status"
    if _DATE_HEADER.search(name):
        return "date"
    if _MONEY_HEADER.search(name):
        return "money"

    if _ratio_matches(
        candidates,
        lambda item: isinstance(item, str) and _normalized_key(item) in _STATUS_VALUES,
    ):
        return "status"
    if _ratio_matches(
        candidates,
        lambda item: (
            isinstance(item, (date, datetime))
            or (isinstance(item, str) and _parse_date(item) is not None)
        ),
    ):
        return "date"
    if _ratio_matches(
        candidates,
        lambda item: (
            isinstance(item, str)
            and bool(re.search(r"(?:₫|đ|vnd|\d\s*k\b|\d\s*tr\b)", item, re.IGNORECASE))
            and _parse_money(item) is not None
        ),
    ):
        return "money"
    if candidates and all(_parse_money(item) is not None for item in candidates):
        return "number"
    return "text"


def normalize_value(
    value: object, inferred_type: InferredType, *, day_first: bool = True
) -> object:
    if inferred_type == "status":
        if value is None or value == "":
            return "completed"
        if isinstance(value, str):
            mapped = _STATUS_VALUES.get(_normalized_key(value))
            return mapped if mapped is not None else unicodedata.normalize("NFC", value).strip()
        return "completed"
    if value is None or value == "":
        return value
    if inferred_type == "date":
        parsed_date = _parse_date(value, day_first=day_first)
        return value if parsed_date is None else parsed_date
    if inferred_type == "money":
        parsed_money = _parse_money(value)
        return value if parsed_money is None else parsed_money
    if inferred_type == "number":
        parsed = _parse_money(value)
        return parsed if parsed is not None else value
    if isinstance(value, str):
        return unicodedata.normalize("NFC", value).strip()
    return value


def normalize_table(
    *,
    name: str,
    source_file: str,
    sheet_name: str | None,
    headers: Sequence[object],
    rows: Sequence[Sequence[object]],
) -> RawTable:
    original_names = [
        "" if header is None else unicodedata.normalize("NFC", str(header)) for header in headers
    ]
    column_values = [
        [row[index] if index < len(row) else None for row in rows]
        for index in range(len(original_names))
    ]
    inferred_types: list[InferredType] = [
        infer_column_type(original_names[index], values)
        for index, values in enumerate(column_values)
    ]
    day_first = [
        _day_first_for_column(values) if inferred_types[index] == "date" else True
        for index, values in enumerate(column_values)
    ]
    columns = [
        RawColumn(original_name=original_names[index], inferred_type=inferred_types[index])
        for index in range(len(original_names))
    ]
    unknown_status_counts: dict[str, dict[str, int]] = {}
    normalized_rows: list[list[object]] = []

    for row in rows:
        normalized_row: list[object] = []
        for index, inferred_type in enumerate(inferred_types):
            value = row[index] if index < len(row) else None
            ambiguous_slash_date = False
            if inferred_type == "date" and day_first[index] is None and isinstance(value, str):
                match = _SLASH_DATE.fullmatch(value)
                ambiguous_slash_date = (
                    match is not None and int(match.group(1)) <= 12 and int(match.group(2)) <= 12
                )
            normalized = (
                value
                if ambiguous_slash_date
                else normalize_value(
                    value,
                    inferred_type,
                    day_first=day_first[index] is not False,
                )
            )
            if (
                inferred_type == "status"
                and isinstance(value, str)
                and value.strip()
                and _normalized_key(value) not in _STATUS_VALUES
            ):
                status_counts = unknown_status_counts.setdefault(original_names[index], {})
                status_counts[value] = status_counts.get(value, 0) + 1
            normalized_row.append(normalized)
        normalized_rows.append(normalized_row)

    return RawTable(
        name=name,
        source_file=source_file,
        sheet_name=sheet_name,
        columns=columns,
        rows=normalized_rows,
        unknown_status_counts=unknown_status_counts,
        default_status=(None if "status" in inferred_types else "completed"),
    )
