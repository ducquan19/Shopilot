"""Vietnamese number and date formats (DESIGN.md: `182.450.000đ`, `182,5 triệu`, `+12,3%`)."""

from __future__ import annotations

from datetime import date


def _group(value: int) -> str:
    return f"{abs(value):,}".replace(",", ".")


def format_int(value: float) -> str:
    rounded = round(value)
    return ("-" if rounded < 0 else "") + _group(rounded)


def format_money(value: float) -> str:
    return f"{format_int(value)}đ"


def format_millions(value: float) -> str:
    return f"{value / 1_000_000:.1f}".replace(".", ",") + " triệu"


def format_decimal(value: float, digits: int = 1) -> str:
    return f"{value:.{digits}f}".replace(".", ",")


def format_percent(value: float, *, signed: bool = False) -> str:
    text = format_decimal(abs(value) if signed else value)
    if signed:
        sign = "+" if value > 0 else ("−" if value < 0 else "")
        return f"{sign}{text}%"
    return f"{text}%"


def format_date(value: date) -> str:
    return value.strftime("%d/%m/%Y")


def format_month(year: int, month: int) -> str:
    return f"{month:02d}/{year}"
