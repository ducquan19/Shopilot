"""Signals and strategy recommendations (F10, `specs/domains.md` §9).

Every number comes from `semantic/metrics.py` queries on the semantic views; texts are templates
(no LLM). Horizons (§9):

- `day`: the last 7 days of data vs. the 7 days before (rising, declining over 3 such windows,
  channel shift, small orders).
- `month`: the last 3 full months (rising and channel shift: last vs. previous month; declining:
  two consecutive months; the other signals over the 3 months), plus slow movers (30 days) and
  the upcoming peak season (≤ 45 days).
- `year`: shown with ≥ 12 full months; the last 3 full months vs. the same months last year
  (rising, declining, channel shift), upcoming peak season, and concentration / returning
  customers over the last 12 full months.

Model-based signals (`model_signals.py`, ADR-0009) come from the time-series analysis in
`signals/pipeline.py`: `day` adds the 7-day revenue and product forecasts and anomalies; `month`
adds the 28-day forecasts, trend tests and calendar effects of the next 30 days; `year` adds all
significant calendar effects. If the analysis fails, the rule signals are still returned.
"""

from __future__ import annotations

import hashlib
import logging
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Literal

import duckdb

from shopilot.db.sandbox import open_sandbox, run_query
from shopilot.formatting import format_date, format_decimal, format_money
from shopilot.qa.execute import WEEKDAYS
from shopilot.qa.profile import WorkspaceProfile, cached_profile, has_semantic_views
from shopilot.qa.time import Period
from shopilot.recommendations import model_signals
from shopilot.recommendations.feedback import Feedback, apply_feedback, load_feedback
from shopilot.recommendations.model_signals import Draft
from shopilot.semantic.metrics import (
    Dimension,
    MetricCode,
    last_sale_query,
    metric_query,
    period_filter,
    product_return_counts_query,
    returning_customers_query,
    small_orders_query,
)
from shopilot.signals.pipeline import Analysis, analyse

logger = logging.getLogger(__name__)

Horizon = Literal["day", "month", "year"]
HORIZONS: tuple[Horizon, ...] = ("day", "month", "year")
Area = Literal["product", "restock", "promotion", "channel", "customer"]
Confidence = Literal["low", "medium", "high"]

MAX_ITEMS = 10
MAX_PER_SIGNAL = 2
EARLY_SIGNAL = "Tín hiệu sớm, chưa đủ để kết luận"
NO_DATA = "Chưa có dữ liệu. Tải file bán hàng để nhận đề xuất."
HIDDEN = "Bạn đã đánh dấu Không phù hợp cho tất cả đề xuất hiện có."
STABLE: dict[Horizon, str] = {
    "day": "Doanh thu và đơn hàng 7 ngày gần nhất chưa có thay đổi đáng chú ý.",
    "month": "Doanh thu và đơn hàng 3 tháng gần nhất chưa có thay đổi đáng chú ý.",
    "year": "Doanh thu và đơn hàng chưa có thay đổi đáng chú ý so với cùng kỳ năm ngoái.",
}

# §9 thresholds.
DECLINE = 0.75
RISE = 1.3
RISE_SHARE = 0.05
SLOW_DAYS = 30
CONCENTRATION = 0.6
PEAK = 1.5
PEAK_DAYS = 45
SMALL_ORDERS = 0.35
STRONG_WEEKDAY = 1.3
CHANNEL_POINTS = 10.0
RETURNS = 2.0
RETURN_MIN_ORDERS = 20
# §9 confidence.
LOW_ORDERS = 30
HIGH_ORDERS = 100
HIGH_MONTHS = 3
SEASONAL_MONTHS = 12

Month = tuple[int, int]


# ── periods ──────────────────────────────────────────────────────────────


def _month_start(month: Month) -> date:
    return date(month[0], month[1], 1)


def _month_end(month: Month) -> date:
    return _month_start(_shift(month, 1)) - timedelta(days=1)


def _shift(month: Month, delta: int) -> Month:
    index = month[0] * 12 + month[1] - 1 + delta
    return index // 12, index % 12 + 1


def _months_text(first: Month, last: Month) -> str:
    """ "08/2026", "06–08/2026" or "11/2025–01/2026"."""
    if first == last:
        return f"{last[1]:02d}/{last[0]}"
    if first[0] == last[0]:
        return f"{first[1]:02d}–{last[1]:02d}/{last[0]}"
    return f"{first[1]:02d}/{first[0]}–{last[1]:02d}/{last[0]}"


@dataclass(frozen=True)
class Window:
    """A period with its Vietnamese texts."""

    period: Period
    label: str
    """Short label for evidence and findings: "08/2026", "06–08/2026", "08–14/09/2026"."""
    prose: str
    """In a sentence after a verb: "tháng 8/2026", "7 ngày gần nhất", "06–08/2025"."""
    question: str
    """Period words for a chatbot question: "tháng 8/2026", "từ 08/09/2026 đến 14/09/2026"."""


def month_window(month: Month, prose: str | None = None) -> Window:
    year, number = month
    return Window(
        Period(f"tháng {number}/{year}", _month_start(month), _month_end(month), False),
        _months_text(month, month),
        prose or f"tháng {number}/{year}",
        f"tháng {number}/{year}",
    )


def months_window(first: Month, last: Month, prose: str | None = None) -> Window:
    text = _months_text(first, last)
    period = Period(text, _month_start(first), _month_end(last), False)
    return Window(period, text, prose or text, _range_question(period))


def days_window(end: date, prose: str) -> Window:
    start = end - timedelta(days=6)
    if (start.year, start.month) == (end.year, end.month):
        label = f"{start.day:02d}–{format_date(end)}"
    elif start.year == end.year:
        label = f"{start.day:02d}/{start.month:02d}–{format_date(end)}"
    else:
        label = f"{format_date(start)}–{format_date(end)}"
    period = Period(prose, start, end, False)
    return Window(period, label, prose, _range_question(period))


def _range_question(period: Period) -> str:
    return f"từ {format_date(period.start)} đến {format_date(period.end)}"


# ── context ─────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class Context:
    connection: duckdb.DuckDBPyConnection
    profile: WorkspaceProfile
    start: date
    end: date
    horizon: Horizon
    analysis: Analysis | None = None

    @property
    def full_months(self) -> list[Month]:
        """Complete months of data, oldest first (the month of the latest date is partial)."""
        first: Month = (self.start.year, self.start.month)
        if self.start.day != 1:
            first = _shift(first, 1)
        last = _shift((self.end.year, self.end.month), -1)
        months: list[Month] = []
        month = first
        while month <= last:
            months.append(month)
            month = _shift(month, 1)
        return months

    def covers(self, period: Period) -> bool:
        return self.start <= period.start and period.end <= self.end

    def rows(self, sql: str) -> list[tuple[object, ...]]:
        return run_query(self.connection, sql, max_rows=10_000).rows

    def by(self, code: MetricCode, dimension: Dimension, window: Window) -> dict[str, float]:
        where = period_filter(window.period.start, window.period.end)
        return {
            str(key): number
            for key, value in self.rows(metric_query(code, where=where, dimensions=[dimension]))
            if key is not None and (number := _number(value)) is not None
        }

    def total(self, code: MetricCode, window: Window) -> float:
        where = period_filter(window.period.start, window.period.end)
        rows = self.rows(metric_query(code, where=where))
        return (_number(rows[0][-1]) if rows else None) or 0.0

    def confidence(self, orders: float, *, seasonal: bool = False) -> Confidence:
        months = len(self.full_months)
        if orders < LOW_ORDERS or (seasonal and months < SEASONAL_MONTHS):
            return "low"
        if orders >= HIGH_ORDERS and months >= HIGH_MONTHS:
            return "high"
        return "medium"


def _number(value: object) -> float | None:
    if value is None or isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


def _pct(value: float, digits: int = 1) -> str:
    return f"{format_decimal(value, digits)}%"


def _signed_pct(value: float) -> str:
    sign = "+" if value > 0 else ("−" if value < 0 else "")
    return f"{sign}{format_decimal(abs(value))}%"


def _ratio(value: float, digits: int = 1) -> str:
    return format_decimal(value, digits)


def _evidence(label: str, value: float, fmt: str, question: str) -> dict[str, Any]:
    # Percentages at display precision (one decimal), so the card shows the finding's number.
    number: float | int = round(value) if fmt != "percent" else round(value, 1)
    return {"label": label, "value": number, "format": fmt, "question": question}


def _item(
    ctx: Context,
    signal: str,
    key: str,
    *,
    area: Area,
    title: str,
    finding: str,
    evidence: list[dict[str, Any]],
    action: str,
    confidence: Confidence,
    impact: float | None = None,
    assumptions: Sequence[str] = (),
    method: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    digest = hashlib.sha1(key.encode("utf-8")).hexdigest()[:8]
    if confidence == "low":
        finding = f"{EARLY_SIGNAL} — {finding}"
    return {
        "id": f"{ctx.horizon}-{signal}-{digest}",
        "horizon": ctx.horizon,
        "area": area,
        "signal": signal,
        "title": title,
        "finding": finding,
        "evidence": evidence,
        "action": action,
        "impactVnd": int(round(impact)) if impact is not None and impact > 0 else None,
        "assumptions": list(assumptions),
        "confidence": confidence,
        "feedback": None,
        "method": dict(method) if method is not None else None,
    }


def _from_drafts(ctx: Context, drafts: Sequence[Draft]) -> list[dict[str, Any]]:
    return [
        _item(
            ctx,
            draft.signal,
            draft.key,
            area=draft.area,
            title=draft.title,
            finding=draft.finding,
            evidence=draft.evidence,
            action=draft.action,
            confidence=draft.confidence,
            impact=draft.impact,
            assumptions=draft.assumptions,
            method=draft.method,
        )
        for draft in drafts
    ]


def _covered(items: Sequence[Mapping[str, Any]], names: Sequence[str]) -> set[str]:
    """Products whose rising/declining rule fired; the trend test does not repeat them."""
    return {
        name
        for name in names
        if any(
            item["signal"] in ("product_rising", "product_declining") and name in item["finding"]
            for item in items
        )
    }


# ── signals ─────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class Plan:
    """What the restock/product texts say for a comparison of `previous` with `current`."""

    current: Window
    previous: Window
    title: Callable[[str], str]
    action: Callable[[str], str]
    assumption: str | None


def product_rising(ctx: Context, plan: Plan) -> list[dict[str, Any]]:
    """Up ≥ 30% vs. the previous window and ≥ 5% of the window's revenue (§9)."""
    current = ctx.by("revenue", "product", plan.current)
    previous = ctx.by("revenue", "product", plan.previous)
    total = ctx.total("revenue", plan.current)
    orders = ctx.by("order_count", "product", plan.current)
    items: list[dict[str, Any]] = []
    for product, now in sorted(current.items()):
        before = previous.get(product, 0.0)
        if before <= 0 or now < RISE * before or total <= 0 or now < RISE_SHARE * total:
            continue
        ratio = now / before
        growth = (
            f"bán gấp {_ratio(ratio)} lần {plan.previous.prose}"
            if ratio >= 2
            else f"tăng {_pct(100 * (ratio - 1))} so với {plan.previous.prose}"
        )
        items.append(
            _item(
                ctx,
                "product_rising",
                product,
                area="restock",
                title=plan.title(product),
                finding=(
                    f"{plan.current.prose[0].upper()}{plan.current.prose[1:]}, {product} {growth} "
                    f"và chiếm {_pct(100 * now / total)} doanh thu."
                ),
                evidence=[
                    _evidence(
                        w.label,
                        value,
                        "money",
                        f"Doanh thu {product} {w.question} là bao nhiêu?",
                    )
                    for w, value in ((plan.previous, before), (plan.current, now))
                ],
                action=plan.action(product),
                confidence=ctx.confidence(orders.get(product, 0.0)),
                impact=now - before if plan.assumption else None,
                assumptions=[plan.assumption] if plan.assumption else [],
            )
        )
    return items


def product_declining(ctx: Context, windows: Sequence[Window], steps: str) -> list[dict[str, Any]]:
    """Revenue down ≥ 25% for each step between consecutive windows, oldest first (§9)."""
    revenues = [ctx.by("revenue", "product", window) for window in windows]
    orders = ctx.by("order_count", "product", windows[-1])
    items: list[dict[str, Any]] = []
    for product in sorted(revenues[0]):
        values = [revenue.get(product, 0.0) for revenue in revenues]
        if values[0] <= 0 or any(
            later > DECLINE * earlier or earlier <= 0
            for earlier, later in zip(values, values[1:], strict=False)
        ):
            continue
        changes = " rồi ".join(
            _signed_pct(100 * (later - earlier) / earlier)
            for earlier, later in zip(values, values[1:], strict=False)
        )
        items.append(
            _item(
                ctx,
                "product_declining",
                product,
                area="product",
                title=f"Xem lại {product}",
                finding=f"Doanh thu {product} giảm {steps}: {changes}.",
                evidence=[
                    _evidence(
                        window.label,
                        value,
                        "money",
                        f"Doanh thu {product} {window.question} là bao nhiêu?",
                    )
                    for window, value in zip(windows, values, strict=True)
                ],
                action=(
                    f"Kiểm tra giá, chất lượng và vị trí của {product} trên menu; thử khuyến mãi "
                    "ngắn ngày để kéo lại doanh thu."
                ),
                confidence=ctx.confidence(orders.get(product, 0.0)),
            )
        )
    return items


def concentration(ctx: Context, window: Window) -> list[dict[str, Any]]:
    """Top 3 products ≥ 60% of revenue (§9)."""
    revenue = ctx.by("revenue", "product", window)
    total = ctx.total("revenue", window)
    top = sorted(revenue.items(), key=lambda item: (-item[1], item[0]))[:3]
    share = sum(value for _name, value in top) / total if total else 0.0
    if len(top) < 3 or share < CONCENTRATION:
        return []
    names = ", ".join(name for name, _value in top)
    return [
        _item(
            ctx,
            "concentration",
            names,
            area="product",
            title="Doanh thu phụ thuộc vào 3 sản phẩm",
            finding=f"{names} chiếm {_pct(100 * share)} doanh thu ({window.label}).",
            evidence=[
                _evidence(
                    "Tỷ trọng 3 sản phẩm",
                    100 * share,
                    "percent",
                    f"Top 3 sản phẩm bán chạy {window.question}?",
                )
            ],
            action="Đẩy thêm 2–3 món khác bằng combo để giảm rủi ro khi món chính chậm bán.",
            confidence=ctx.confidence(ctx.total("order_count", window)),
        )
    ]


def small_orders(ctx: Context, window: Window) -> list[dict[str, Any]]:
    """≥ 35% of orders below 50% of the AOV (§9)."""
    where = period_filter(window.period.start, window.period.end)
    rows = ctx.rows(small_orders_query(where))
    if not rows:
        return []
    small, count, aov = (_number(value) or 0.0 for value in rows[0])
    if count <= 0 or small < SMALL_ORDERS * count:
        return []
    half = round(aov / 2)
    return [
        _item(
            ctx,
            "small_orders",
            "small_orders",
            area="promotion",
            title=f"Thử combo cho đơn dưới {format_money(half)}",
            finding=(
                f"{_pct(100 * small / count)} số đơn {window.prose} có giá trị dưới một nửa giá "
                f"trị đơn trung bình ({format_money(aov)})."
            ),
            evidence=[
                _evidence(
                    "Tỷ lệ đơn nhỏ",
                    100 * small / count,
                    "percent",
                    f"Giá trị đơn trung bình {window.question} là bao nhiêu?",
                ),
                _evidence(
                    "Giá trị đơn trung bình",
                    aov,
                    "money",
                    f"Giá trị đơn trung bình {window.question} là bao nhiêu?",
                ),
            ],
            action="Tạo combo 2 món hoặc ưu đãi khi mua thêm để tăng giá trị mỗi đơn.",
            confidence=ctx.confidence(count),
        )
    ]


def strong_weekday(ctx: Context, window: Window) -> list[dict[str, Any]]:
    """Best weekday ≥ 30% above the worst (§9)."""
    revenue = {
        int(day): value
        for day, value in ctx.by("revenue", "weekday", window).items()
        if day.isdigit()
    }
    if len(revenue) < 2:
        return []
    best = max(revenue, key=lambda day: revenue[day])
    worst = min(revenue, key=lambda day: revenue[day])
    if revenue[worst] <= 0 or revenue[best] < STRONG_WEEKDAY * revenue[worst]:
        return []
    question = f"Doanh thu theo ngày trong tuần {window.question}?"
    ratio = _ratio(revenue[best] / revenue[worst], 2)
    return [
        _item(
            ctx,
            "strong_weekday",
            "strong_weekday",
            area="promotion",
            title="Dồn khuyến mãi vào ngày bán chậm",
            finding=(
                f"{WEEKDAYS[best]} có doanh thu cao gấp {ratio} lần ngày bán chậm nhất trong "
                f"tuần ({window.label})."
            ),
            evidence=[
                _evidence(WEEKDAYS[best], revenue[best], "money", question),
                _evidence(WEEKDAYS[worst], revenue[worst], "money", question),
            ],
            action=(
                f"Chạy khuyến mãi vào {WEEKDAYS[worst]}, ngày bán chậm nhất, thay vì dàn đều "
                "cả tuần."
            ),
            confidence=ctx.confidence(ctx.total("order_count", window)),
        )
    ]


def channel_shift(ctx: Context, previous: Window, current: Window) -> list[dict[str, Any]]:
    """A channel's revenue share changes ≥ 10 percentage points (§9)."""
    before = ctx.by("revenue", "channel", previous)
    after = ctx.by("revenue", "channel", current)
    total_before, total_after = sum(before.values()), sum(after.values())
    if total_before <= 0 or total_after <= 0:
        return []
    orders = ctx.by("order_count", "channel", current)
    items: list[dict[str, Any]] = []
    for channel in sorted(set(before) | set(after)):
        old = 100 * before.get(channel, 0.0) / total_before
        new = 100 * after.get(channel, 0.0) / total_after
        if abs(new - old) < CHANNEL_POINTS:
            continue
        down = new < old
        items.append(
            _item(
                ctx,
                "channel_shift",
                channel,
                area="channel",
                title=f"Tỷ trọng {channel} đang giảm" if down else f"{channel} đang tăng tỷ trọng",
                finding=(
                    f"Tỷ trọng doanh thu của {channel} {'giảm' if down else 'tăng'} từ "
                    f"{_pct(old)} ({previous.label}) {'xuống' if down else 'lên'} {_pct(new)} "
                    f"({current.label})."
                ),
                evidence=[
                    _evidence(
                        f"{channel} {window.label}",
                        share,
                        "percent",
                        f"Doanh thu theo kênh {window.question}?",
                    )
                    for window, share in ((previous, old), (current, new))
                ],
                action=(
                    f"Xem lại giá, khuyến mãi và giờ phục vụ của {channel}; chuyển bớt nguyên "
                    "liệu và nhân sự sang các kênh đang tăng."
                    if down
                    else f"Ưu tiên {channel}: kiểm tra menu, giá và thời gian chuẩn bị đơn trên "
                    "kênh này."
                ),
                confidence=ctx.confidence(orders.get(channel, 0.0)),
            )
        )
    return items


def slow_movers(ctx: Context, window: Window) -> list[dict[str, Any]]:
    """No sales in the last 30 days, sold before that (§9)."""
    orders = ctx.by("order_count", "product", window)
    items: list[dict[str, Any]] = []
    for product, last in ctx.rows(last_sale_query()):
        if product is None or not isinstance(last, date):
            continue
        days = (ctx.end - last).days
        if days < SLOW_DAYS:
            continue
        name = str(product)
        items.append(
            _item(
                ctx,
                "slow_mover",
                name,
                area="product",
                title=f"{name} không bán được {days} ngày",
                finding=(
                    f"{name} không có đơn nào từ {format_date(last + timedelta(days=1))} đến "
                    f"{format_date(ctx.end)}."
                ),
                evidence=[
                    _evidence(
                        "Số ngày không bán",
                        days,
                        "number",
                        f"Doanh thu {name} theo tháng?",
                    )
                ],
                action=(
                    "Kiểm tra món này còn trên menu không; nếu còn, thử bán kèm combo hoặc tạm "
                    "ngưng nhập nguyên liệu."
                ),
                confidence=ctx.confidence(orders.get(name, 0.0)),
            )
        )
    return items


def high_returns(ctx: Context, window: Window) -> list[dict[str, Any]]:
    """Return rate ≥ 2× the average of products with ≥ 20 orders (§9)."""
    where = period_filter(window.period.start, window.period.end)
    rates: dict[str, tuple[float, float]] = {}
    for product, completed, returned in ctx.rows(product_return_counts_query(where)):
        done, back = _number(completed) or 0.0, _number(returned) or 0.0
        if product is not None and done + back >= RETURN_MIN_ORDERS:
            rates[str(product)] = (100 * back / (done + back), done + back)
    if not rates:
        return []
    average = sum(rate for rate, _orders in rates.values()) / len(rates)
    items: list[dict[str, Any]] = []
    for product, (rate, orders) in sorted(rates.items()):
        if average <= 0 or rate < RETURNS * average:
            continue
        question = f"Tỷ lệ trả hàng của {product} {window.question} là bao nhiêu?"
        items.append(
            _item(
                ctx,
                "high_returns",
                product,
                area="product",
                title=f"Xem lại chất lượng {product}",
                finding=(
                    f"Tỷ lệ trả lại của {product} là {_pct(rate)}, trong khi trung bình các "
                    f"món là {_pct(average)} ({window.label})."
                ),
                evidence=[
                    _evidence(product, rate, "percent", question),
                    _evidence(
                        "Trung bình các món",
                        average,
                        "percent",
                        f"Tỷ lệ trả hàng {window.question} là bao nhiêu?",
                    ),
                ],
                action=(
                    "Kiểm tra công thức, nguyên liệu và cách đóng gói của món; hỏi khách lý do "
                    "trả lại."
                ),
                confidence=ctx.confidence(orders),
            )
        )
    return items


def returning_customers(ctx: Context, window: Window) -> list[dict[str, Any]]:
    """Share of revenue from customers with ≥ 2 orders (§9; a finding, no threshold)."""
    if not ctx.profile.has_customer:
        return []
    where = period_filter(window.period.start, window.period.end)
    rows = ctx.rows(returning_customers_query(where))
    if not rows:
        return []
    repeat, total = (_number(value) or 0.0 for value in rows[0])
    if total <= 0:
        return []
    share = 100 * repeat / total
    return [
        _item(
            ctx,
            "returning_customers",
            "returning_customers",
            area="customer",
            title="Giữ chân khách quen",
            finding=(
                f"Khách có từ 2 đơn trở lên mang về {_pct(share)} doanh thu của các đơn có thông "
                f"tin khách ({window.label})."
            ),
            evidence=[
                _evidence(
                    "Doanh thu từ khách quen",
                    share,
                    "percent",
                    f"Tỷ lệ khách quay lại {window.question} là bao nhiêu?",
                )
            ],
            action="Tạo chương trình tích điểm hoặc ưu đãi cho khách quen để giữ tần suất mua.",
            confidence=ctx.confidence(ctx.total("order_count", window)),
        )
    ]


def seasonal_peak(ctx: Context) -> list[dict[str, Any]]:
    """Same month last year ≥ 50% above the monthly average, starting ≤ 45 days away (§9)."""
    months = ctx.full_months
    if not months:
        return []
    recent = months[-12:]
    revenue = {
        key: value
        for key, value in ctx.by("revenue", "month", months_window(months[0], months[-1])).items()
    }
    values = [revenue.get(f"{y:04d}-{m:02d}", 0.0) for y, m in recent]
    average = sum(values) / len(values)
    items: list[dict[str, Any]] = []
    upcoming = _shift((ctx.end.year, ctx.end.month), 1)
    while _month_start(upcoming) <= ctx.end + timedelta(days=PEAK_DAYS):
        last_year = _shift(upcoming, -12)
        before = revenue.get(f"{last_year[0]:04d}-{last_year[1]:02d}")
        if before is not None and average > 0 and before >= PEAK * average:
            window = month_window(last_year)
            orders = ctx.total("order_count", window)
            items.append(
                _item(
                    ctx,
                    "seasonal_peak",
                    f"{upcoming[0]}-{upcoming[1]}",
                    area="restock",
                    title=f"Chuẩn bị cho mùa cao điểm tháng {upcoming[1]}/{upcoming[0]}",
                    finding=(
                        f"Tháng {last_year[1]}/{last_year[0]} doanh thu đạt "
                        f"{format_money(before)}, cao hơn {_pct(100 * (before / average - 1))} "
                        "so với trung bình tháng."
                    ),
                    evidence=[
                        _evidence(
                            window.label,
                            before,
                            "money",
                            f"Doanh thu {window.question} là bao nhiêu?",
                        ),
                        _evidence(
                            "Trung bình tháng",
                            average,
                            "money",
                            "Doanh thu theo tháng 12 tháng gần nhất?",
                        ),
                    ],
                    action=(
                        f"Lên kế hoạch nhập hàng và nhân sự cho tháng {upcoming[1]}/{upcoming[0]} "
                        "từ bây giờ."
                    ),
                    confidence=ctx.confidence(orders, seasonal=True),
                    impact=before - average,
                    assumptions=[
                        f"Nhu cầu tháng {upcoming[1]}/{upcoming[0]} tương tự tháng "
                        f"{last_year[1]}/{last_year[0]}."
                    ],
                )
            )
        upcoming = _shift(upcoming, 1)
    return items


# ── horizons ────────────────────────────────────────────────────────────


def _day(ctx: Context) -> list[dict[str, Any]] | str:
    current = days_window(ctx.end, "7 ngày gần nhất")
    previous = days_window(ctx.end - timedelta(days=7), "7 ngày trước đó")
    if not ctx.covers(previous.period):
        return "Cần ít nhất 14 ngày dữ liệu để so sánh 7 ngày gần nhất với 7 ngày trước đó."
    items = product_rising(
        ctx,
        Plan(
            current,
            previous,
            title=lambda product: f"Chuẩn bị thêm {product} cho tuần tới",
            action=lambda product: f"Tăng lượng {product} chuẩn bị mỗi ngày trong 7 ngày tới.",
            assumption="Nhu cầu 7 ngày tới giữ mức 7 ngày gần nhất.",
        ),
    )
    earlier = days_window(ctx.end - timedelta(days=14), "7 ngày trước nữa")
    if ctx.covers(earlier.period):
        items += product_declining(ctx, [earlier, previous, current], "2 tuần liên tiếp")
    items += channel_shift(ctx, previous, current)
    items += small_orders(ctx, current)
    if ctx.analysis is not None:
        items += _from_drafts(
            ctx,
            [
                *model_signals.revenue_forecast(ctx.analysis, 7),
                *model_signals.demand_forecast(ctx.analysis, 7),
                *model_signals.demand_anomaly(ctx.analysis),
            ],
        )
    return items


def _month(ctx: Context) -> list[dict[str, Any]] | str:
    months = ctx.full_months
    if len(months) < 3:
        return "Cần ít nhất 3 tháng dữ liệu đầy đủ để phân tích theo tháng."
    m2, m1, m0 = months[-3], months[-2], months[-1]
    current = month_window(m0)
    previous = month_window(m1, prose=f"tháng {m1[1]}")
    window = months_window(m2, m0, prose=f"trong {_months_text(m2, m0)}")
    upcoming = _shift(m0, 1)
    items = product_rising(
        ctx,
        Plan(
            current,
            previous,
            title=lambda product: f"Chuẩn bị thêm {product} cho tháng {upcoming[1]}",
            action=lambda product: (
                f"Tăng lượng {product} chuẩn bị mỗi ngày trong tháng {upcoming[1]}/{upcoming[0]}."
            ),
            assumption=(
                f"Nhu cầu tháng {upcoming[1]}/{upcoming[0]} giữ mức tháng {m0[1]}/{m0[0]}."
            ),
        ),
    )
    items += product_declining(
        ctx, [month_window(m2), month_window(m1), current], "2 tháng liên tiếp"
    )
    # Order among equal impact and confidence (`rank` keeps it): the most actionable first.
    items += seasonal_peak(ctx)
    if ctx.analysis is not None:
        covered = _covered(items, [p.name for p in ctx.analysis.products])
        items += _from_drafts(
            ctx,
            [
                *model_signals.revenue_forecast(ctx.analysis, 28),
                *model_signals.demand_forecast(ctx.analysis, 28),
                *model_signals.trend_shift(ctx.analysis, covered),
                *model_signals.calendar_effect(ctx.analysis, model_signals.LOOKAHEAD_DAYS),
            ],
        )
    items += channel_shift(ctx, month_window(m1), current)
    items += strong_weekday(ctx, window)
    items += small_orders(ctx, window)
    items += concentration(ctx, window)
    items += high_returns(ctx, window)
    items += slow_movers(ctx, window)
    items += returning_customers(ctx, window)
    return items


def _year(ctx: Context) -> list[dict[str, Any]] | str:
    months = ctx.full_months
    first, last = months[-3], months[-1]
    current = months_window(first, last)
    previous = months_window(_shift(first, -12), _shift(last, -12), prose="cùng kỳ năm ngoái")
    items: list[dict[str, Any]] = []
    if ctx.covers(previous.period):
        items += product_rising(
            ctx,
            Plan(
                current,
                previous,
                title=lambda product: f"Tăng nguồn hàng cho {product}",
                action=lambda product: (
                    f"Đưa {product} vào kế hoạch nhập hàng và khuyến mãi cho cả năm tới."
                ),
                assumption=None,
            ),
        )
        items += product_declining(ctx, [previous, current], "so với cùng kỳ năm ngoái")
        items += channel_shift(ctx, previous, current)
    items += seasonal_peak(ctx)
    year = months_window(months[-12], last)
    items += concentration(ctx, year)
    items += returning_customers(ctx, year)
    if ctx.analysis is not None:
        items += _from_drafts(ctx, model_signals.calendar_effect(ctx.analysis, None))
    return items


CONFIDENCE_RANK: dict[str, int] = {"high": 0, "medium": 1, "low": 2}


def rank(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """§9: the revenue forecast first, then estimated impact descending (none last), then
    confidence; at most 2 per signal and 10 in all."""
    ordered = sorted(
        items,
        key=lambda item: (
            item.get("signal") != "revenue_forecast",
            -(item["impactVnd"] or 0),
            item["impactVnd"] is None,
            CONFIDENCE_RANK[str(item["confidence"])],
        ),
    )
    shown: list[dict[str, Any]] = []
    per_signal: dict[str, int] = {}
    for item in ordered:
        signal = item.get("signal")
        if isinstance(signal, str):
            if per_signal.get(signal, 0) >= MAX_PER_SIGNAL:
                continue
            per_signal[signal] = per_signal.get(signal, 0) + 1
        shown.append(item)
    return shown[:MAX_ITEMS]


def _empty(horizon: Horizon) -> dict[str, Any]:
    year = horizon == "year"
    return {
        "horizon": horizon,
        "dataEndsAt": None,
        "available": not year,
        "unavailableReason": (
            "Cần ít nhất 12 tháng dữ liệu để so sánh với cùng kỳ năm ngoái." if year else None
        ),
        "emptyReason": None if year else NO_DATA,
        "items": [],
    }


def safe_analysis(
    connection: duckdb.DuckDBPyConnection, profile: WorkspaceProfile
) -> Analysis | None:
    """The time-series analysis, or None when there is no data or it fails (the rule signals
    are then shown alone, so the recommendations page keeps working)."""
    if profile.is_empty or profile.data_start is None or profile.data_end is None:
        return None
    try:
        return analyse(connection, profile.data_start, profile.data_end)
    except Exception:
        logger.exception("Time-series analysis failed; showing rule signals only")
        return None


def build_recommendations(
    connection: duckdb.DuckDBPyConnection,
    profile: WorkspaceProfile,
    horizon: Horizon,
    feedback: Mapping[str, Feedback] | None = None,
    analysis: Analysis | None = None,
) -> dict[str, Any]:
    """Recommendations of one horizon; with `feedback`, hidden "Không phù hợp" ones are left out
    before the list is cut to 10 (F12). Without `analysis`, it is computed here."""
    if profile.is_empty or profile.data_start is None or profile.data_end is None:
        return _empty(horizon)
    if analysis is None:
        analysis = safe_analysis(connection, profile)
    ctx = Context(connection, profile, profile.data_start, profile.data_end, horizon, analysis)
    body: dict[str, Any] = {
        "horizon": horizon,
        "dataEndsAt": ctx.end.isoformat(),
        "available": True,
        "unavailableReason": None,
        "emptyReason": None,
        "items": [],
    }
    if horizon == "year" and len(ctx.full_months) < SEASONAL_MONTHS:
        body["available"] = False
        body["unavailableReason"] = (
            f"Dữ liệu hiện có {len(ctx.full_months)} tháng đầy đủ; cần ít nhất 12 tháng để so "
            "sánh với cùng kỳ năm ngoái."
        )
        return body
    found = {"day": _day, "month": _month, "year": _year}[horizon](ctx)
    if isinstance(found, str):
        body["emptyReason"] = found
        return body
    shown = found if feedback is None else apply_feedback(found, feedback)
    body["items"] = rank(shown)
    if not body["items"]:
        body["emptyReason"] = HIDDEN if found else STABLE[horizon]
    return body


_CACHE: dict[tuple[str, Horizon], tuple[tuple[int, int], dict[str, Any]]] = {}
_ANALYSES: dict[str, tuple[tuple[int, int], Analysis | None]] = {}


def workspace_analysis(
    warehouse: Path, connection: duckdb.DuckDBPyConnection, profile: WorkspaceProfile
) -> Analysis | None:
    """The analysis of a warehouse, shared by the three horizons and recomputed when the
    warehouse changes."""
    stat = warehouse.stat()
    version = (stat.st_mtime_ns, stat.st_size)
    key = str(warehouse.resolve())
    hit = _ANALYSES.get(key)
    if hit is not None and hit[0] == version:
        return hit[1]
    analysis = safe_analysis(connection, profile)
    _ANALYSES[key] = (version, analysis)
    return analysis


def recommendations(warehouse: Path, horizon: Horizon) -> dict[str, Any]:
    """Recommendations of a workspace, recomputed when the warehouse changes (after an import,
    a column confirmation, a product merge or a rule change)."""
    if not warehouse.exists():
        return _empty(horizon)
    stat = warehouse.stat()
    version = (stat.st_mtime_ns, stat.st_size)
    key = (str(warehouse.resolve()), horizon)
    hit = _CACHE.get(key)
    if hit is not None and hit[0] == version:
        return hit[1]
    connection = open_sandbox(warehouse)
    try:
        if not has_semantic_views(connection):
            return _empty(horizon)
        profile = cached_profile(connection, warehouse)
        body = build_recommendations(
            connection,
            profile,
            horizon,
            load_feedback(connection),
            workspace_analysis(warehouse, connection, profile),
        )
    finally:
        connection.close()
    _CACHE[key] = (version, body)
    return body


def find_recommendation(warehouse: Path, recommendation_id: str) -> dict[str, Any] | None:
    """A current recommendation by id, hidden or not (for feedback); None when unknown."""
    horizon = parse_horizon(recommendation_id.split("-", 1)[0])
    if horizon is None or not warehouse.exists():
        return None
    connection = open_sandbox(warehouse)
    try:
        if not has_semantic_views(connection):
            return None
        profile = cached_profile(connection, warehouse)
        if profile.is_empty or profile.data_start is None or profile.data_end is None:
            return None
        ctx = Context(
            connection,
            profile,
            profile.data_start,
            profile.data_end,
            horizon,
            workspace_analysis(warehouse, connection, profile),
        )
        if horizon == "year" and len(ctx.full_months) < SEASONAL_MONTHS:
            return None
        found = {"day": _day, "month": _month, "year": _year}[horizon](ctx)
    finally:
        connection.close()
    if isinstance(found, str):
        return None
    return next((item for item in found if item["id"] == recommendation_id), None)


def parse_horizon(value: str | None) -> Horizon | None:
    for horizon in HORIZONS:
        if horizon == value:
            return horizon
    return None
