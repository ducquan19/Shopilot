"""Ground truth for the sample workspace, computed straight from the files (SHP-003).

Deliberately independent of `shopilot.importing` and `shopilot.semantic`: it re-implements the
rules of `specs/domains.md` §4, §4.1 and §6 in plain Python so the evaluation set can check the
real pipeline against it.

Usage: cd ai-services && uv run python scripts/build_expected.py [sample_dir]
"""

from __future__ import annotations

import csv
import json
import sys
import unicodedata
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

from python_calamine import CalamineWorkbook

SAMPLE_DIR = Path(__file__).resolve().parents[2] / "data" / "sample"

POS_CHANNEL = "Cửa hàng"
ORDER_FILE = "DanhSachHoaDon.xlsx"
LINE_FILES = ("DanhSachHoaDonChiTiet_1.xlsx", "DanhSachHoaDonChiTiet_2.xlsx")
ONLINE_FILE = "don-hang-online.csv"

# specs/domains.md §4 status table (independent copy, sample values only).
STATUS: dict[str, str] = {
    "hoàn thành": "completed",
    "hoàn tất": "completed",
    "xong": "completed",
    "completed": "completed",
    "đã hủy": "cancelled",
    "hủy": "cancelled",
    "hủy đơn": "cancelled",
    "cancelled": "cancelled",
    "trả hàng/hoàn tiền": "returned",
    "trả hàng": "returned",
    "trả lại": "returned",
    "hoàn trả": "returned",
    "returned": "returned",
    "chờ xử lý": "pending",
    "đang xử lý": "pending",
    "đang giao dịch": "pending",
    "pending": "pending",
}


@dataclass
class Order:
    order_id: str
    day: date
    status: str
    customer: str | None
    amount: int
    channel: str


@dataclass(frozen=True)
class Line:
    order_id: str
    product: str
    quantity: int
    amount: int
    cost: int | None


# ── reading ──────────────────────────────────────────────────────────────


def _text(value: object) -> str:
    return unicodedata.normalize("NFC", str(value)).strip() if value is not None else ""


def _money(value: object) -> int:
    if isinstance(value, (int, float)):
        return round(value)
    digits = "".join(ch for ch in _text(value) if ch.isdigit() or ch == "-")
    return int(digits) if digits not in ("", "-") else 0


def _day(value: object) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, (int, float)):
        return (datetime(1899, 12, 30) + timedelta(days=float(value))).date()
    text = _text(value)
    if "/" in text:
        day, month, year = text.split(" ")[0].split("/")
        return date(int(year), int(month), int(day))
    return datetime.fromisoformat(text).date()


def _status(value: object) -> str:
    key = _text(value).casefold()
    if key not in STATUS:
        raise ValueError(f"status not in the §4 table: {value!r}")
    return STATUS[key]


def read_sheet(path: Path) -> list[dict[str, object]]:
    """Rows of the first sheet keyed by header; the header is the first row with ≥ 2 text cells."""
    workbook = CalamineWorkbook.from_path(str(path))  # pyright: ignore[reportUnknownMemberType]
    try:
        rows: list[list[object]] = workbook.get_sheet_by_name(workbook.sheet_names[0]).to_python()
    finally:
        workbook.close()
    rows = [row for row in rows if any(_text(cell) for cell in row)]
    header_index = next(
        (
            index
            for index, row in enumerate(rows[:10])
            if sum(1 for cell in row if _text(cell)) >= 2
            and all(isinstance(cell, str) for cell in row if _text(cell))
        ),
        0,
    )
    headers = [_text(cell) for cell in rows[header_index]]
    return [dict(zip(headers, row, strict=False)) for row in rows[header_index + 1 :]]


def load_pos(sample_dir: Path) -> tuple[list[Order], list[Line], int]:
    """POS orders and lines. Fully identical lines inside the batch are dropped (rule `drop`)."""
    orders = [
        Order(
            order_id=_text(row["Mã hóa đơn"]),
            day=_day(row["Thời gian"]),
            status=_status(row["Trạng thái"]),
            customer=_text(row["Mã KH"]) or None,
            amount=_money(row["Tổng sau giảm giá"]),
            channel=POS_CHANNEL,
        )
        for row in read_sheet(sample_dir / ORDER_FILE)
    ]
    seen: set[tuple[str, ...]] = set()
    lines: list[Line] = []
    duplicates = 0
    for file_name in LINE_FILES:
        for row in read_sheet(sample_dir / file_name):
            key = tuple(_text(value) for value in row.values())
            if key in seen:
                duplicates += 1
                continue
            seen.add(key)
            lines.append(
                Line(
                    order_id=_text(row["Mã hóa đơn"]),
                    product=_text(row["Tên hàng"]),
                    quantity=int(_money(row["Số lượng"])),
                    amount=_money(row["Thành tiền"]),
                    cost=_money(row["Giá vốn"]),
                )
            )
    return orders, lines, duplicates


def load_online(sample_dir: Path) -> tuple[list[Order], list[Line]]:
    """Flat online table: one row per line; the order amount is the sum of its lines."""
    path = sample_dir / ONLINE_FILE
    if not path.exists():
        return [], []
    with path.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    orders: dict[str, Order] = {}
    lines: list[Line] = []
    for row in rows:
        order_id = row["Mã đơn"].strip()
        amount = _money(row["Thành tiền"])
        lines.append(Line(order_id, row["Món"].strip(), int(row["Số lượng"]), amount, None))
        order = orders.get(order_id)
        if order is None:
            orders[order_id] = Order(
                order_id=order_id,
                day=_day(row["Ngày giờ"]),
                status=_status(row["Trạng thái"]),
                customer=None,
                amount=amount,
                channel=row["Kênh"].strip(),
            )
        else:
            order.amount += amount
    return list(orders.values()), lines


# ── rules (§4.1) ─────────────────────────────────────────────────────────


def order_gaps(orders: Sequence[Order], lines: Iterable[Line]) -> dict[str, int]:
    """gap = order amount − sum of its line amounts (`order_amount_gap`)."""
    line_totals: dict[str, int] = defaultdict(int)
    for line in lines:
        line_totals[line.order_id] += line.amount
    return {order.order_id: order.amount - line_totals[order.order_id] for order in orders}


def apply_excluded_gaps(orders: Sequence[Order], gaps: dict[str, int], excluded: set[int]) -> int:
    """Rule `exclude`: subtract the gap from orders whose gap is exactly an excluded value."""
    changed = 0
    for order in orders:
        gap = gaps[order.order_id]
        if gap in excluded:
            order.amount -= gap
            changed += 1
    return changed


# ── metrics (§6) ─────────────────────────────────────────────────────────


def _month(day: date) -> str:
    return f"{day.year:04d}-{day.month:02d}"


def _round(value: float, digits: int = 4) -> float:
    return round(value, digits)


def _block(orders: Sequence[Order], lines_by_order: dict[str, list[Line]]) -> dict[str, Any]:
    completed = [order for order in orders if order.status == "completed"]
    returned = sum(1 for order in orders if order.status == "returned")
    cancelled = sum(1 for order in orders if order.status == "cancelled")
    revenue = sum(order.amount for order in completed)
    order_count = len(completed)
    completed_lines = [
        line for order in completed for line in lines_by_order.get(order.order_id, [])
    ]
    costed = [line for line in completed_lines if line.cost is not None]
    customers: dict[str, int] = defaultdict(int)
    for order in completed:
        if order.customer:
            customers[order.customer] += 1
    return {
        "revenue": revenue,
        "orderCount": order_count,
        "aov": _round(revenue / order_count, 2) if order_count else None,
        "unitsSold": sum(line.quantity for line in completed_lines),
        "lineRevenue": sum(line.amount for line in completed_lines),
        "grossProfit": (
            sum(line.amount for line in costed)
            - sum(line.quantity * (line.cost or 0) for line in costed)
            if costed
            else None
        ),
        "cancelRate": _round(100 * cancelled / len(orders), 2) if orders else None,
        "returnRate": (
            _round(100 * returned / (order_count + returned), 2) if order_count + returned else None
        ),
        "customerCount": len(customers),
        "repeatRate": (
            _round(100 * sum(1 for n in customers.values() if n >= 2) / len(customers), 2)
            if customers
            else None
        ),
    }


def compute(
    orders: Sequence[Order], lines: Sequence[Line], groups: dict[str, str]
) -> dict[str, Any]:
    lines_by_order: dict[str, list[Line]] = defaultdict(list)
    for line in lines:
        lines_by_order[line.order_id].append(line)
    by_month_channel: dict[tuple[str, str], list[Order]] = defaultdict(list)
    by_month: dict[str, list[Order]] = defaultdict(list)
    for order in orders:
        by_month_channel[(_month(order.day), order.channel)].append(order)
        by_month[_month(order.day)].append(order)

    product_month: dict[tuple[str, str], dict[str, int]] = defaultdict(
        lambda: {"revenue": 0, "unitsSold": 0}
    )
    status_by_order = {order.order_id: order for order in orders}
    for line in lines:
        order = status_by_order.get(line.order_id)
        if order is None or order.status != "completed":
            continue
        cell = product_month[(_month(order.day), groups.get(line.product, line.product))]
        cell["revenue"] += line.amount
        cell["unitsSold"] += line.quantity

    days = sorted(order.day for order in orders)
    return {
        "dataRange": {"start": days[0].isoformat(), "end": days[-1].isoformat()},
        "monthly": [
            {"month": month, **_block(month_orders, lines_by_order)}
            for month, month_orders in sorted(by_month.items())
        ],
        "monthlyByChannel": [
            {"month": month, "channel": channel, **_block(group, lines_by_order)}
            for (month, channel), group in sorted(by_month_channel.items())
        ],
        "productMonthly": [
            {"month": month, "product": product, **values}
            for (month, product), values in sorted(product_month.items())
        ],
        "total": _block(orders, lines_by_order),
    }


# ── signals (§9, Month horizon: last 3 full months before the data end) ──


def signals(
    result: dict[str, Any], orders: Sequence[Order], lines: Sequence[Line], groups: dict[str, str]
) -> list[dict[str, Any]]:
    months = [row["month"] for row in result["monthly"]]
    end = date.fromisoformat(result["dataRange"]["end"])
    full = [m for m in months if m < _month(end)]
    if len(full) < 3:
        return []
    last3, last, prev, prev2 = full[-3:], full[-1], full[-2], full[-3]
    found: list[dict[str, Any]] = []

    product_rev: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for row in result["productMonthly"]:
        product_rev[row["product"]][row["month"]] += row["revenue"]
    month_total = {row["month"]: row["revenue"] for row in result["monthly"]}

    for product, per_month in sorted(product_rev.items()):
        a, b, c = per_month.get(prev2, 0), per_month.get(prev, 0), per_month.get(last, 0)
        if a > 0 and b > 0 and b <= 0.75 * a and c <= 0.75 * b:
            found.append(
                {
                    "type": "declining_product",
                    "fires": True,
                    "product": product,
                    "revenue": {prev2: a, prev: b, last: c},
                }
            )
        if b > 0 and c >= 1.3 * b and c >= 0.05 * month_total[last]:
            found.append(
                {
                    "type": "rising_product",
                    "fires": True,
                    "product": product,
                    "revenue": {prev: b, last: c},
                    "share": _round(100 * c / month_total[last], 2),
                }
            )

    window = sum(month_total[m] for m in last3)
    ranked = sorted(
        ((sum(v.get(m, 0) for m in last3), p) for p, v in product_rev.items()), reverse=True
    )
    top3 = sum(value for value, _ in ranked[:3])
    found.append(
        {
            "type": "few_product_dependence",
            "fires": top3 >= 0.6 * window,
            "top3": [p for _, p in ranked[:3]],
            "share": _round(100 * top3 / window, 2),
        }
    )

    window_orders = [o for o in orders if _month(o.day) in last3 and o.status == "completed"]
    aov = sum(o.amount for o in window_orders) / len(window_orders)
    small = sum(1 for o in window_orders if o.amount < 0.5 * aov)
    found.append(
        {
            "type": "many_small_orders",
            "fires": small >= 0.35 * len(window_orders),
            "share": _round(100 * small / len(window_orders), 2),
            "aov": _round(aov, 2),
        }
    )

    weekday: dict[int, int] = defaultdict(int)
    for o in window_orders:
        weekday[o.day.weekday()] += o.amount
    best, worst = max(weekday.values()), min(weekday.values())
    found.append(
        {
            "type": "strong_weekday",
            "fires": best >= 1.3 * worst,
            "bestWeekday": max(weekday, key=weekday.__getitem__),
            "ratio": _round(best / worst, 4),
        }
    )

    shares: dict[str, dict[str, float]] = defaultdict(dict)
    for row in result["monthlyByChannel"]:
        if row["month"] in (prev, last):
            shares[row["channel"]][row["month"]] = 100 * row["revenue"] / month_total[row["month"]]
    for channel, per in sorted(shares.items()):
        change = per.get(last, 0.0) - per.get(prev, 0.0)
        if abs(change) >= 10:
            found.append(
                {
                    "type": "channel_shift",
                    "fires": True,
                    "channel": channel,
                    "share": {
                        prev: _round(per.get(prev, 0.0), 2),
                        last: _round(per.get(last, 0.0), 2),
                    },
                }
            )

    order_by_id = {o.order_id: o for o in orders}
    last_sale: dict[str, date] = {}
    for line in lines:
        order = order_by_id.get(line.order_id)
        if order and order.status == "completed":
            product = groups.get(line.product, line.product)
            last_sale[product] = max(last_sale.get(product, order.day), order.day)
    for product, day in sorted(last_sale.items()):
        if day <= end - timedelta(days=30):
            found.append(
                {
                    "type": "slow_mover",
                    "fires": True,
                    "product": product,
                    "lastSale": day.isoformat(),
                }
            )

    product_orders: dict[str, dict[str, set[str]]] = defaultdict(lambda: defaultdict(set))
    for line in lines:
        order = order_by_id.get(line.order_id)
        if order and _month(order.day) in last3 and order.status in ("completed", "returned"):
            product_orders[groups.get(line.product, line.product)][order.status].add(order.order_id)
    rates = {
        p: len(s["returned"]) / (len(s["completed"]) + len(s["returned"]))
        for p, s in product_orders.items()
        if len(s["completed"]) + len(s["returned"]) >= 20
    }
    average = sum(rates.values()) / len(rates) if rates else 0.0
    for product, rate in sorted(rates.items()):
        if average and rate >= 2 * average:
            found.append(
                {
                    "type": "high_returns",
                    "fires": True,
                    "product": product,
                    "returnRate": _round(100 * rate, 2),
                    "averageRate": _round(100 * average, 2),
                }
            )
    return found


# ── main ─────────────────────────────────────────────────────────────────


def build(sample_dir: Path) -> dict[str, Any]:
    manifest = json.loads((sample_dir / "manifest.json").read_text(encoding="utf-8"))
    groups: dict[str, str] = {
        variant: group["name"]
        for group in manifest.get("productGroups", [])
        for variant in group["names"]
    }
    excluded = {
        int(rule["value"])
        for rule in manifest["rules"]
        if rule["type"] == "order_amount_gap" and rule["option"] == "exclude"
    }
    orders, lines, duplicates = load_pos(sample_dir)
    changed = apply_excluded_gaps(orders, order_gaps(orders, lines), excluded)
    online_orders, online_lines = load_online(sample_dir)
    all_orders, all_lines = orders + online_orders, lines + online_lines
    result = compute(all_orders, all_lines, groups)
    result["rulesApplied"] = {
        "duplicateLinesDropped": duplicates,
        "ordersWithExcludedGap": changed,
        "excludedGaps": sorted(excluded),
    }
    result["productGroups"] = manifest.get("productGroups", [])
    full_months = [
        row for row in result["monthly"] if row["month"] < result["dataRange"]["end"][:7]
    ]
    result["kpis"] = {
        "lastFullMonth": full_months[-1] if full_months else None,
        "partialMonth": result["monthly"][-1],
    }
    result["signals"] = signals(result, all_orders, all_lines, groups)
    return result


def main(argv: list[str]) -> None:
    sample_dir = Path(argv[1]) if len(argv) > 1 else SAMPLE_DIR
    result = build(sample_dir)
    (sample_dir / "expected.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
        newline="\n",
    )


if __name__ == "__main__":
    main(sys.argv)
