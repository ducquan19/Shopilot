"""Column type inference and safe value normalization for imported tables (`domains.md` §4)."""

import math
import re
import unicodedata
from collections.abc import Callable, Sequence
from datetime import date, datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Literal
from zoneinfo import ZoneInfo

from shopilot.importing.models import RawColumn, RawTable

InferredType = Literal["date", "money", "number", "status", "text"]
# Types whose cells must parse; a cell that does not is "unreadable" (§4.1 `unparsed_values`).
PARSED_TYPES: frozenset[str] = frozenset({"date", "money", "number"})

_VIETNAM = ZoneInfo("Asia/Ho_Chi_Minh")
_DATE_HEADER = re.compile(r"(date|time|ngày|thời gian)", re.IGNORECASE)
_MONEY_HEADER = re.compile(
    r"(amount|money|price|cost|revenue|subtotal|vnd|giá|tiền|doanh thu|thành tiền)",
    re.IGNORECASE,
)
_STATUS_HEADER = re.compile(r"(status|trạng thái)", re.IGNORECASE)

# --- Text -------------------------------------------------------------------------------------

# Zero-width characters, BOM and soft hyphen are dropped; no-break spaces become spaces.
_INVISIBLE: dict[int, str | None] = {
    **dict.fromkeys((0x200B, 0x200C, 0x200D, 0x2060, 0xFEFF, 0x00AD), None),
    **dict.fromkeys((0x00A0, 0x2007, 0x202F), " "),
}
_WHITESPACE = re.compile(r"\s+")
_EXCEL_TEXT = re.compile(r'^="(.*)"$')
# Cells that mean "no value" in exports (accounting dash, spreadsheet errors).
_PLACEHOLDERS = frozenset(
    {"-", "--", "---", "—", "–", "n/a", "#n/a", "na", "null", "none", "nan", "#value!", "#ref!"}
)


def clean_text(value: str) -> str:
    """NFC, no invisible characters, trimmed, Excel `="0123"` unwrapped.

    Inner spacing is kept: "Cold  brew (L)" vs "Cold brew (L)" is a product-merge suggestion
    (§5) the user confirms, not something the import decides.
    """
    text = unicodedata.normalize("NFC", value).translate(_INVISIBLE).strip()
    excel_text = _EXCEL_TEXT.fullmatch(text)
    return excel_text.group(1).strip() if excel_text is not None else text


def is_placeholder(value: object) -> bool:
    return isinstance(value, str) and clean_text(value).casefold() in _PLACEHOLDERS


def _fold(value: str) -> str:
    """Case- and accent-insensitive key: "Đã Hủy" → "da huy"."""
    text = clean_text(value).casefold().replace("đ", "d")
    without_marks = "".join(
        character
        for character in unicodedata.normalize("NFKD", text)
        if not unicodedata.combining(character)
    )
    return _WHITESPACE.sub(" ", re.sub(r"[^\w]+", " ", without_marks)).strip()


# --- Status -----------------------------------------------------------------------------------

_STATUS_VALUES: dict[str, str] = {
    # completed
    "completed": "completed",
    "complete": "completed",
    "done": "completed",
    "delivered": "completed",
    "success": "completed",
    "successful": "completed",
    "paid": "completed",
    "hoàn thành": "completed",
    "hoàn tất": "completed",
    "đã hoàn thành": "completed",
    "xong": "completed",
    "thành công": "completed",
    "đã giao": "completed",
    "đã giao hàng": "completed",
    "giao thành công": "completed",
    "giao hàng thành công": "completed",
    "đã nhận": "completed",
    "đã nhận hàng": "completed",
    "đã thanh toán": "completed",
    # cancelled
    "cancelled": "cancelled",
    "canceled": "cancelled",
    "cancel": "cancelled",
    "đã hủy": "cancelled",
    "hủy": "cancelled",
    "hủy đơn": "cancelled",
    "đã hủy đơn": "cancelled",
    "hủy bỏ": "cancelled",
    "đã hủy bỏ": "cancelled",
    # returned
    "returned": "returned",
    "return": "returned",
    "refunded": "returned",
    "refund": "returned",
    "trả hàng/hoàn tiền": "returned",
    "trả hàng": "returned",
    "đã trả hàng": "returned",
    "hoàn tiền": "returned",
    "đã hoàn tiền": "returned",
    "trả lại": "returned",
    "hoàn trả": "returned",
    "hoàn hàng": "returned",
    "đã hoàn hàng": "returned",
    # pending
    "pending": "pending",
    "processing": "pending",
    "shipping": "pending",
    "confirmed": "pending",
    "unpaid": "pending",
    "chờ xử lý": "pending",
    "đang xử lý": "pending",
    "chờ xác nhận": "pending",
    "đã xác nhận": "pending",
    "đang giao dịch": "pending",
    "chờ lấy hàng": "pending",
    "chờ giao hàng": "pending",
    "đang giao": "pending",
    "đang giao hàng": "pending",
    "đang vận chuyển": "pending",
    "chờ thanh toán": "pending",
    "chưa thanh toán": "pending",
    "đơn mới": "pending",
}
# Matching ignores case, accents, spacing and punctuation: "Da huy", "HỦY ĐƠN", "Huỷ đơn".
_STATUS_LOOKUP: dict[str, str] = {_fold(key): status for key, status in _STATUS_VALUES.items()}


def known_status(value: str) -> str | None:
    return _STATUS_LOOKUP.get(_fold(value))


# --- Dates ------------------------------------------------------------------------------------

# Excel serial numbers accepted as dates: 01/01/1970 to 31/12/2100. Smaller numbers are counts.
_SERIAL_MIN, _SERIAL_MAX = 25_569, 73_415
_SERIAL_TEXT = re.compile(r"^\d{5}(?:\.\d+)?$")
_ISO_DATETIME = re.compile(
    r"^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?(?:Z|[+-]\d{2}:?\d{2})?$"
)
_WEEKDAY = re.compile(
    r"^(?:thứ\s*(?:hai|ba|tư|năm|sáu|bảy|[2-7])|chủ\s*nhật|cn|t[2-7]"
    r"|mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?\s*[,\-]?\s+",
)
_CLOCK = re.compile(
    r"(?<![\d.])(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,]\d+)?)?\s*(am|pm|sa|ch)?(?![\d:])"
)
_HOUR_WORD = re.compile(r"(?<![\d.])(\d{1,2})\s*(?:h|giờ)\s*(?:(\d{1,2})\s*(?:p|phút)?)?(?![\d\w])")
_FILLER_WORDS = re.compile(r"(?<!\w)(?:ngày|năm|lúc|vào)(?!\w)")
_MONTH_MARKER = re.compile(r"(?<![a-zà-ỹ])(?:tháng|thg|th|t)\s*\.?\s*(\d{1,2})(?!\d)")
_MONTH_NAMES = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}  # fmt: skip
_MONTH_NAME = re.compile(
    r"(?<![a-z])(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?![a-z])"
)
_DATE_TOKEN = re.compile(r"m\d{1,2}|\d+")
_DATE_SEPARATORS = re.compile(r"[\s/\-.,]+")


def _from_serial(serial: float) -> date | datetime | None:
    if not math.isfinite(serial) or not _SERIAL_MIN <= serial <= _SERIAL_MAX:
        return None
    result = datetime(1899, 12, 30) + timedelta(days=serial)
    return result if result.time() != time.min else result.date()


def _split_clock(text: str) -> tuple[str, time | None] | None:
    """Remove the time of day from `text`. None when a time is present but invalid."""
    match = _CLOCK.search(text)
    if match is not None:
        hour, minute = int(match.group(1)), int(match.group(2))
        second = int(match.group(3) or 0)
        meridiem = match.group(4)
    else:
        match = _HOUR_WORD.search(text)
        if match is None:
            return text, None
        hour, minute, second, meridiem = int(match.group(1)), int(match.group(2) or 0), 0, None
    if meridiem in {"pm", "ch"} and hour < 12:
        hour += 12
    elif meridiem in {"am", "sa"} and hour == 12:
        hour = 0
    if hour > 23 or minute > 59 or second > 59:
        return None
    return text[: match.start()] + " " + text[match.end() :], time(hour, minute, second)


def _date_tokens(text: str) -> tuple[list[str], time | None] | None:
    """`text` as date tokens (`m6` = month 6 from a word, digits otherwise) and a time."""
    text = _WEEKDAY.sub("", clean_text(text).casefold())
    split = _split_clock(text)
    if split is None:
        return None
    text, clock = split
    text = _FILLER_WORDS.sub(" ", text)
    text = _MONTH_MARKER.sub(lambda match: f" m{int(match.group(1))} ", text)
    text = _MONTH_NAME.sub(lambda match: f" m{_MONTH_NAMES[match.group(1)]} ", text)
    tokens = _DATE_TOKEN.findall(text)
    # Anything other than tokens and separators (words, a second time) is not a date.
    if _DATE_SEPARATORS.sub("", _DATE_TOKEN.sub("", text)):
        return None
    return tokens, clock


def _year(token: str) -> int | None:
    if len(token) == 4:
        return int(token)
    if len(token) == 2:
        return 2000 + int(token)
    return None


def numeric_day_month(value: object) -> tuple[int, int] | None:
    """The first two numbers of an all-numeric date with the year last ("04/05/2026"), else None.

    Used to decide whether a column proves its day/month order (§4 Dates, `date_order`).
    """
    if not isinstance(value, str):
        return None
    parsed = _date_tokens(value)
    if parsed is None:
        return None
    tokens, _clock = parsed
    if (
        len(tokens) != 3
        or any(token.startswith("m") for token in tokens)
        or len(tokens[0]) > 2
        or len(tokens[1]) > 2
        or _year(tokens[2]) is None
    ):
        return None
    return int(tokens[0]), int(tokens[1])


def _parse_iso(text: str) -> date | datetime | None:
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(_VIETNAM).replace(tzinfo=None)
    return parsed if len(text) > 10 else parsed.date()


def _parse_date(
    value: object, *, day_first: bool = True, serial_text: bool = False
) -> date | datetime | None:
    """Read a date in any common shop format (§4 Dates). None when it is not a date.

    `serial_text` also accepts Excel serial numbers written as text ("45809"); only for columns
    already known to hold dates, since a 5-digit code would otherwise look like a date.
    """
    if isinstance(value, datetime):
        if value.tzinfo is not None:
            return value.astimezone(_VIETNAM).replace(tzinfo=None)
        return value
    if isinstance(value, date):
        return value
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float, Decimal)):
        return _from_serial(float(value))
    if not isinstance(value, str):
        return None
    text = clean_text(value)
    if not text:
        return None
    if serial_text and _SERIAL_TEXT.fullmatch(text):
        return _from_serial(float(text))
    if _ISO_DATETIME.fullmatch(text):
        iso = _parse_iso(text)
        if iso is not None:
            return iso

    parsed = _date_tokens(text)
    if parsed is None:
        return None
    tokens, clock = parsed
    months = [token for token in tokens if token.startswith("m")]
    numbers = [token for token in tokens if not token.startswith("m")]
    year: int | None
    if len(months) == 1 and len(numbers) == 2:
        # "1 thg 6 2025", "Jun 1, 2025", "2025 tháng 6 1"
        month = int(months[0][1:])
        if len(numbers[0]) == 4:
            year, day_text = int(numbers[0]), numbers[1]
        else:
            day_text, year = numbers[0], _year(numbers[1])
        if len(day_text) > 2:
            return None
        day = int(day_text)
    elif not months and len(numbers) == 3:
        if len(numbers[0]) == 4 and len(numbers[1]) <= 2 and len(numbers[2]) <= 2:
            year, month, day = int(numbers[0]), int(numbers[1]), int(numbers[2])
        elif len(numbers[0]) <= 2 and len(numbers[1]) <= 2:
            first, second = int(numbers[0]), int(numbers[1])
            day, month = (first, second) if day_first else (second, first)
            year = _year(numbers[2])
        else:
            return None
    else:
        return None
    if year is None or not 1900 <= year <= 2100:
        return None
    try:
        parsed_date = date(year, month, day)
    except ValueError:
        return None
    return parsed_date if clock is None else datetime.combine(parsed_date, clock)


def _day_first_for_column(values: list[object]) -> bool | None:
    first_exceeds_twelve = False
    second_exceeds_twelve = False
    for value in values:
        parts = numeric_day_month(value)
        if parts is None:
            continue
        first_exceeds_twelve |= parts[0] > 12
        second_exceeds_twelve |= parts[1] > 12
    if first_exceeds_twelve:
        return True
    if second_exceeds_twelve:
        return False
    return None


# --- Money and numbers ------------------------------------------------------------------------

_CURRENCY = re.compile(r"vnđ|vnd|đồng|₫|đ")
_MONEY_UNITS: dict[str, int] = {
    "k": 1_000,
    "nghìn": 1_000,
    "ngàn": 1_000,
    "tr": 1_000_000,
    "triệu": 1_000_000,
    "củ": 1_000_000,
    "tỷ": 1_000_000_000,
    "tỉ": 1_000_000_000,
}
_MONEY_SUFFIX = re.compile(
    r"^(\d+(?:[.,]\d+)?)\s*("
    + "|".join(sorted(_MONEY_UNITS, key=len, reverse=True))
    + r")\s*(\d*)$"
)
_QUANTITY_UNIT = re.compile(
    r"\s*(?:cái|chiếc|sp|sản phẩm|hộp|gói|chai|lon|ly|cốc|phần|suất|đôi|bộ|cuốn|quyển|thùng"
    r"|túi|kg|g|lít|l|ml|pcs|pc)\.?$"
)
_GROUPED = re.compile(r"^\d{1,3}(?:([.,])\d{3})(?:\1\d{3})*$")
_SPACE_GROUPED = re.compile(r"^\d{1,3}(?: \d{3})+(?:[.,]\d+)?$")
_PLAIN_NUMBER = re.compile(r"^\d+(?:[.,]\d+)?$")
_MIXED_SEPARATORS = re.compile(r"^\d{1,3}(?:([.,])\d{3})*([.,])\d+$")


def _decimal_from_text(text: str) -> Decimal | None:
    """Unsigned number with VN or EN separators (§4 Money): groups of exactly 3 digits after a
    separator are thousands ("90.000", "1,200,000"), otherwise the separator is the decimal mark.
    """
    if _SPACE_GROUPED.fullmatch(text):
        text = text.replace(" ", "")
    if _GROUPED.fullmatch(text):
        return Decimal(text.replace(".", "").replace(",", ""))
    mixed = _MIXED_SEPARATORS.fullmatch(text)
    if mixed is not None and mixed.group(1) is not None and mixed.group(1) != mixed.group(2):
        # "1.200.000,50" or "1,200,000.50": the last separator is the decimal mark.
        thousands = mixed.group(1)
        return Decimal(text.replace(thousands, "").replace(",", "."))
    if _PLAIN_NUMBER.fullmatch(text):
        return Decimal(text.replace(",", "."))
    return None


def _signed_text(value: str) -> tuple[str, int]:
    text = clean_text(value).casefold()
    sign = 1
    if text.startswith("(") and text.endswith(")"):
        text, sign = text[1:-1].strip(), -1
    if text[:1] in {"-", "+"}:
        sign = -sign if text[0] == "-" else sign
        text = text[1:].strip()
    return text, sign


def _round_vnd(amount: Decimal) -> int:
    return int(amount.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _parse_money(value: object) -> int | None:
    """Integer VND from a number or text such as "1.200.000đ", "50k", "1tr2", "(50.000)"."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float, Decimal)):
        if isinstance(value, float) and not math.isfinite(value):
            return None
        try:
            return _round_vnd(Decimal(str(value)))
        except InvalidOperation:
            return None
    if not isinstance(value, str):
        return None

    text, sign = _signed_text(value)
    text = _CURRENCY.sub("", text).strip()
    if text[:1] == "-" and sign == 1:
        text, sign = text[1:].strip(), -1
    if not text:
        return None

    suffix = _MONEY_SUFFIX.fullmatch(text)
    if suffix is not None:
        base_text, unit, fraction = suffix.groups()
        try:
            base = Decimal(base_text.replace(",", "."))
            if fraction:
                # "1tr2" is one point two million, "2k5" two and a half thousand.
                base += Decimal(f"0.{fraction}")
        except InvalidOperation:
            return None
        return sign * _round_vnd(base * _MONEY_UNITS[unit])

    amount = _decimal_from_text(text)
    return None if amount is None else sign * _round_vnd(amount)


def _parse_number(value: object) -> int | float | None:
    """A count or measure: "2", "1,5", "1.500", "3 cái". Leading-zero codes are not numbers."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, (float, Decimal)):
        number = float(value)
        if not math.isfinite(number):
            return None
        return int(number) if number.is_integer() else number
    if not isinstance(value, str):
        return None
    # "+84901234567": phone numbers are text.
    if re.fullmatch(r"\+\d{9,}", clean_text(value).replace(" ", "")):
        return None
    text, sign = _signed_text(value)
    text = _QUANTITY_UNIT.sub("", text).strip()
    # "0901234567", "00123": phone numbers and codes keep their leading zeros as text.
    if re.match(r"^0\d", text):
        return None
    amount = _decimal_from_text(text)
    if amount is None:
        return None
    amount *= sign
    return int(amount) if amount == amount.to_integral_value() else float(amount)


# --- Inference and normalization --------------------------------------------------------------


def _non_empty(values: list[object]) -> list[object]:
    return [
        value
        for value in values
        if value is not None
        and not (isinstance(value, str) and not clean_text(value))
        and not is_placeholder(value)
    ]


def _ratio(values: list[object], predicate: Callable[[object], bool]) -> float:
    if not values:
        return 0.0
    return sum(1 for value in values if predicate(value)) / len(values)


def _ratio_matches(values: list[object], predicate: Callable[[object], bool]) -> bool:
    return bool(values) and _ratio(values, predicate) >= 0.6


def _is_date(value: object, *, serial_text: bool = False) -> bool:
    """Readable as a date in either day/month order (the column decides the order later)."""
    return (
        _parse_date(value, serial_text=serial_text) is not None
        or _parse_date(value, day_first=False, serial_text=serial_text) is not None
    )


def _is_text_date(value: object) -> bool:
    return isinstance(value, (date, datetime)) or (isinstance(value, str) and _is_date(value))


def infer_column_type(name: str, values: list[object]) -> InferredType:
    """§4 Column types: a header hint wins only when at least half of the values agree with it."""
    candidates = _non_empty(values)
    if _STATUS_HEADER.search(name):
        return "status"
    if _DATE_HEADER.search(name) and (
        not candidates or _ratio(candidates, lambda item: _is_date(item, serial_text=True)) >= 0.5
    ):
        return "date"
    if _MONEY_HEADER.search(name) and (
        not candidates or _ratio(candidates, lambda item: _parse_money(item) is not None) >= 0.5
    ):
        return "money"

    if _ratio_matches(
        candidates,
        lambda item: isinstance(item, str) and known_status(item) is not None,
    ):
        return "status"
    if _ratio_matches(candidates, _is_text_date):
        return "date"
    if _ratio_matches(
        candidates,
        lambda item: (
            isinstance(item, str)
            and bool(
                re.search(
                    r"(?:₫|đ|vnd|\d\s*k\b|\d\s*tr\b|\d\s*(?:triệu|nghìn|ngàn)\b)",
                    item,
                    re.IGNORECASE,
                )
            )
            and _parse_money(item) is not None
        ),
    ):
        return "money"
    if candidates and all(_parse_number(item) is not None for item in candidates):
        return "number"
    return "text"


def parse_value(value: object, inferred_type: str, *, day_first: bool = True) -> object:
    """The parsed value of a non-empty cell of a date/money/number column, or None."""
    if inferred_type == "date":
        return _parse_date(value, day_first=day_first, serial_text=True)
    if inferred_type == "money":
        return _parse_money(value)
    if inferred_type == "number":
        return _parse_number(value)
    return value


def is_unparsed(value: object, inferred_type: str) -> bool:
    """True when a cell of a date/money/number column could not be read (§4.1 `unparsed_values`).

    Normalized cells are already parsed; staged cells reloaded from JSON hold ISO date strings,
    which parse again. Empty cells and placeholders ("-", "N/A") are empty, not unreadable.
    """
    if inferred_type not in PARSED_TYPES or not isinstance(value, str):
        return False
    if not clean_text(value) or is_placeholder(value):
        return False
    if inferred_type == "date":
        return not _is_date(value, serial_text=True)
    return parse_value(value, inferred_type) is None


def normalize_value(
    value: object, inferred_type: InferredType, *, day_first: bool = True
) -> object:
    if inferred_type == "status":
        if value is None or (isinstance(value, str) and not clean_text(value)):
            return "completed"
        if isinstance(value, str):
            mapped = known_status(value)
            return mapped if mapped is not None else clean_text(value)
        return "completed"
    if value is None or value == "":
        return value
    if inferred_type in PARSED_TYPES:
        if is_placeholder(value) or (isinstance(value, str) and not clean_text(value)):
            return None
        parsed = parse_value(value, inferred_type, day_first=day_first)
        if parsed is not None:
            return parsed
        return clean_text(value) if isinstance(value, str) else value
    if isinstance(value, str):
        return clean_text(value)
    return value


def normalize_table(
    *,
    name: str,
    source_file: str,
    sheet_name: str | None,
    headers: Sequence[object],
    rows: Sequence[Sequence[object]],
) -> RawTable:
    # Header names are only NFC-normalized: they key confirmed mappings and workspace rules.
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
            ambiguous_numeric_date = False
            if inferred_type == "date" and day_first[index] is None:
                parts = numeric_day_month(value)
                ambiguous_numeric_date = parts is not None and parts[0] <= 12 and parts[1] <= 12
            normalized = (
                clean_text(value)
                if ambiguous_numeric_date and isinstance(value, str)
                else normalize_value(
                    value,
                    inferred_type,
                    day_first=day_first[index] is not False,
                )
            )
            if (
                inferred_type == "status"
                and isinstance(value, str)
                and clean_text(value)
                and known_status(value) is None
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
