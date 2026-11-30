"""Compile a validated query plan into SQL over `v_orders` / `v_tx`, run it, shape the result.

Everything numeric happens here, in code (ADR-0005): periods come from `resolve_period`, metrics
from `semantic/metrics.py`, differences and percentages from `change`.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date
from typing import Literal

import duckdb

from shopilot.db.sandbox import run_query
from shopilot.formatting import format_date
from shopilot.qa.plan import PlanFilter, QueryPlan
from shopilot.qa.profile import WorkspaceProfile, match_values
from shopilot.qa.sql_guard import validate_sql
from shopilot.qa.time import (
    Period,
    TimeExpr,
    align_to_partial,
    outside_range_message,
    range_status,
    resolve_period,
)
from shopilot.qa.trace import view_columns
from shopilot.semantic.metrics import (
    METRICS,
    Dimension,
    MetricCode,
    channels_without_cost_query,
    is_line_level,
    metric_query,
    orders_with_extra_amount_query,
    period_filter,
)
from shopilot.semantic.views import LINES_VIEW, ORDERS_VIEW, literal

ColumnFormat = Literal["money", "number", "percent", "date", "datetime", "text"]
ResultKind = Literal["answer", "no_data", "not_found"]
Cell = str | int | float | None

WEEKDAYS = {
    1: "Thứ Hai",
    2: "Thứ Ba",
    3: "Thứ Tư",
    4: "Thứ Năm",
    5: "Thứ Sáu",
    6: "Thứ Bảy",
    7: "Chủ nhật",
}
DIMENSION_LABELS: dict[Dimension, str] = {
    "month": "Tháng",
    "day": "Ngày",
    "weekday": "Thứ",
    "channel": "Kênh",
    "product": "Sản phẩm",
    "category": "Nhóm hàng",
    "customer": "Khách hàng",
}
METRIC_FORMATS: dict[MetricCode, ColumnFormat] = {
    "revenue": "money",
    "order_count": "number",
    "units_sold": "number",
    "aov": "money",
    "cancel_rate": "percent",
    "return_rate": "percent",
    "customer_count": "number",
    "repeat_rate": "percent",
    "gross_profit": "money",
}
PRODUCT_REVENUE_NOTE = "Doanh thu theo sản phẩm chỉ tính tiền hàng, chưa gồm phụ thu của đơn"
FORECAST_RANGE = 0.15
ALL_TIME_LABEL = "toàn bộ dữ liệu"


@dataclass(frozen=True)
class Column:
    key: str
    label: str
    format: ColumnFormat


@dataclass(frozen=True)
class Comparison:
    metric: MetricCode
    current: float | None
    previous: float | None
    difference: float | None
    change_pct: float | None


@dataclass
class PlanResult:
    kind: ResultKind
    metrics: list[MetricCode] = field(default_factory=list[MetricCode])
    dimensions: list[Dimension] = field(default_factory=list[Dimension])
    periods: list[Period] = field(default_factory=list[Period])
    columns: list[Column] = field(default_factory=list[Column])
    rows: list[dict[str, Cell]] = field(default_factory=list[dict[str, Cell]])
    comparisons: list[Comparison] = field(default_factory=list[Comparison])
    notes: list[str] = field(default_factory=list[str])
    sql: list[str] = field(default_factory=list[str])
    sources: list[tuple[str, str]] = field(default_factory=list[tuple[str, str]])
    """(view, where) pairs read by the answer, for the trace and source rows."""
    used: dict[str, set[str]] = field(default_factory=dict[str, set[str]])
    """View columns read per view (F08 "tables and columns used")."""
    message: str | None = None
    truncated: bool = False
    is_estimate: bool = False
    time_series: bool = False
    ranked: bool = False
    """Rows are sorted by the first metric, highest first ("top", "nhiều nhất")."""


def change(current: float | None, previous: float | None) -> tuple[float | None, float | None]:
    """§6: difference = A − B; % change = (A − B) / |B|, not computed when B = 0."""
    if current is None or previous is None:
        return None, None
    difference = current - previous
    return difference, (100.0 * difference / abs(previous) if previous != 0 else None)


def _number(value: object) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    try:
        return float(str(value))
    except ValueError:
        return None


def _clean(value: object, metric: MetricCode | None = None) -> Cell:
    number = _number(value)
    if number is None:
        return None if value is None else str(value)
    if metric is not None and METRIC_FORMATS[metric] in ("money", "number"):
        return round(number) if METRIC_FORMATS[metric] == "number" or metric != "aov" else number
    return number


def _dimension_value(dimension: Dimension, value: object) -> Cell:
    if value is None:
        return None
    if dimension == "weekday":
        return WEEKDAYS.get(int(str(value)), str(value))
    if dimension == "month":
        year, month = str(value).split("-")
        return f"{month}/{year}"
    if dimension == "day" and isinstance(value, date):
        return format_date(value)
    return str(value)


def period_text(period: Period) -> str:
    if period.start == period.end:
        return format_date(period.start)
    return f"{format_date(period.start)} – {format_date(period.end)}"


class Executor:
    def __init__(
        self, connection: duckdb.DuckDBPyConnection, profile: WorkspaceProfile, anchor: date
    ) -> None:
        self._connection = connection
        self._profile = profile
        self._anchor = anchor

    # ── helpers ──
    def _run(self, sql: str) -> list[tuple[object, ...]]:
        safe = validate_sql(sql)
        result = run_query(self._connection, safe)
        self._last_truncated = result.truncated
        return result.rows

    def _resolve(self, expr: TimeExpr | None, reference: Period | None = None) -> Period:
        if expr is None:
            start = self._profile.data_start or self._anchor
            end = self._profile.data_end or self._anchor
            return Period(ALL_TIME_LABEL, start, min(end, self._anchor), False)
        return resolve_period(
            expr, self._anchor, data_start=self._profile.data_start, reference=reference
        )

    def _filters_sql(self, filters: Sequence[PlanFilter]) -> tuple[str, bool, list[str]]:
        """SQL conditions for validated filters, whether they are line-level, and unmatched."""
        conditions: list[str] = []
        unmatched: list[str] = []
        line_filter = False
        for item in filters:
            candidates = self._profile.dimension_values.get(item.dimension, ())
            values = match_values(item.values, candidates)
            if not values:
                unmatched.extend(item.values)
                continue
            if item.dimension in ("product", "category"):
                line_filter = True
            conditions.append(
                f"{item.dimension} IN ({', '.join(literal(value) for value in values)})"
            )
        return " AND ".join(conditions), line_filter, unmatched

    # ── entry point ──
    def execute(self, plan: QueryPlan) -> PlanResult:
        if self._profile.is_empty:
            return PlanResult(kind="no_data", message="Chưa có dữ liệu bán hàng trong workspace")
        if plan.forecast:
            return self._forecast()
        missing = sorted(
            {role for code in plan.metrics for role in self._profile.missing_roles(code)}
        )
        if missing:
            labels = ", ".join(METRICS[code].label.lower() for code in plan.metrics)
            return PlanResult(
                kind="no_data",
                message=f"chưa có dữ liệu để tính {labels}: {_missing_text(missing)}",
            )
        filter_sql, line_filter, unmatched = self._filters_sql(plan.filters)
        if unmatched:
            return PlanResult(
                kind="not_found",
                message="Không tìm thấy "
                + ", ".join(f'"{v}"' for v in unmatched)
                + " trong dữ liệu",
            )

        main = self._resolve(plan.time.to_expr() if plan.time else None)
        periods = [main]
        notes: list[str] = []
        if plan.compare_time is not None:
            previous = self._resolve(plan.compare_time.to_expr(), reference=main)
            aligned = align_to_partial(main, previous)
            if aligned != previous:
                notes.append(
                    f"So sánh cùng số ngày: {period_text(main)} với {period_text(aligned)}"
                )
            periods.append(aligned)
        data_start, data_end = self._profile.data_start, self._profile.data_end
        assert data_start is not None and data_end is not None
        for period in periods:
            if range_status(period, data_start, data_end) == "outside":
                return PlanResult(
                    kind="no_data",
                    periods=periods,
                    message=outside_range_message(data_start, data_end),
                )
        if main.partial:
            notes.append(f"{main.label} chưa trọn kỳ, tính đến {format_date(main.end)}")
        if main.end > data_end:
            notes.append(f"Dữ liệu chỉ có đến {format_date(data_end)}")

        dims = list(plan.group_by)
        result = PlanResult(
            kind="answer", metrics=list(plan.metrics), dimensions=dims, periods=periods, notes=notes
        )
        wheres = [
            " AND ".join(part for part in (period_filter(p.start, p.end), filter_sql) if part)
            for p in periods
        ]
        per_period = [self._metric_rows(plan, where, dims, line_filter, result) for where in wheres]
        result.ranked = (
            plan.sort is not None and plan.sort.by == "value" and plan.sort.direction == "desc"
        )
        self._shape(plan, result, per_period)
        self._add_notes(plan, result, wheres, line_filter)
        return result

    def _metric_rows(
        self,
        plan: QueryPlan,
        where: str,
        dims: list[Dimension],
        line_filter: bool,
        result: PlanResult,
    ) -> dict[tuple[Cell, ...], dict[MetricCode, Cell]]:
        values: dict[tuple[Cell, ...], dict[MetricCode, Cell]] = {}
        order: list[tuple[Cell, ...]] = []
        for code in plan.metrics:
            sql = metric_query(code, where=where, dimensions=dims, line_filter=line_filter)
            result.sql.append(sql)
            view = LINES_VIEW if is_line_level(code, dims, line_filter) else ORDERS_VIEW
            if (view, where) not in result.sources:
                result.sources.append((view, where))
            extra = [
                "event_date" if d in ("month", "day", "weekday") else d
                for d in (*dims, *(f.dimension for f in plan.filters))
            ]
            result.used.setdefault(view, set()).update(view_columns(code, view, extra))
            for row in self._run(sql):
                key = tuple(_dimension_value(d, row[i]) for i, d in enumerate(dims))
                if key not in values:
                    values[key] = {}
                    order.append(key)
                values[key][code] = _clean(row[len(dims)], code)
            result.truncated = result.truncated or self._last_truncated
        return {key: values[key] for key in order}

    def _sorted_keys(
        self, plan: QueryPlan, rows: dict[tuple[Cell, ...], dict[MetricCode, Cell]]
    ) -> list[tuple[Cell, ...]]:
        keys = list(rows)
        if plan.sort is not None:
            reverse = plan.sort.direction == "desc"
            if plan.sort.by == "value":
                first = plan.metrics[0]
                keys.sort(key=lambda k: _number(rows[k].get(first)) or 0.0, reverse=reverse)
            else:
                sort_by = plan.sort.by
                index = next(i for i, d in enumerate(plan.group_by) if d == sort_by)
                keys.sort(key=lambda k: str(k[index]), reverse=reverse)
        if plan.limit is not None:
            keys = keys[: plan.limit]
        return keys

    def _shape(
        self,
        plan: QueryPlan,
        result: PlanResult,
        per_period: list[dict[tuple[Cell, ...], dict[MetricCode, Cell]]],
    ) -> None:
        dims = result.dimensions
        result.time_series = dims in (["month"], ["day"])
        dim_columns = [Column(d, DIMENSION_LABELS[d], "text") for d in dims]
        main_rows = per_period[0]
        if len(per_period) == 1:
            result.columns = dim_columns + [
                Column(code, METRICS[code].label, METRIC_FORMATS[code]) for code in plan.metrics
            ]
            for key in self._sorted_keys(plan, main_rows):
                row: dict[str, Cell] = {d: key[i] for i, d in enumerate(dims)}
                row.update({code: main_rows[key].get(code) for code in plan.metrics})
                result.rows.append(row)
            return
        previous_rows = per_period[1]
        current_period, previous_period = result.periods
        if not dims:
            result.columns = [Column("period", "Kỳ", "text")] + [
                Column(code, METRICS[code].label, METRIC_FORMATS[code]) for code in plan.metrics
            ]
            for period, rows in ((previous_period, previous_rows), (current_period, main_rows)):
                values = rows.get((), {})
                row = {"period": period.label}
                row.update({code: values.get(code) for code in plan.metrics})
                result.rows.append(row)
            for code in plan.metrics:
                current = _number(main_rows.get((), {}).get(code))
                previous = _number(previous_rows.get((), {}).get(code))
                difference, pct = change(current, previous)
                result.comparisons.append(Comparison(code, current, previous, difference, pct))
            return
        result.columns = list(dim_columns)
        for code in plan.metrics:
            label, fmt = METRICS[code].label, METRIC_FORMATS[code]
            result.columns += [
                Column(f"{code}_current", f"{label} {current_period.label}", fmt),
                Column(f"{code}_previous", f"{label} {previous_period.label}", fmt),
                Column(f"{code}_change", "Chênh lệch", fmt),
                Column(f"{code}_change_pct", "Thay đổi", "percent"),
            ]
        for key in self._sorted_keys(plan, main_rows):
            row = {d: key[i] for i, d in enumerate(dims)}
            for code in plan.metrics:
                current = _number(main_rows[key].get(code))
                previous = _number(previous_rows.get(key, {}).get(code))
                difference, pct = change(current, previous)
                row.update(
                    {
                        f"{code}_current": main_rows[key].get(code),
                        f"{code}_previous": previous_rows.get(key, {}).get(code),
                        f"{code}_change": _clean(difference, code)
                        if difference is not None
                        else None,
                        f"{code}_change_pct": pct,
                    }
                )
            result.rows.append(row)

    def _add_notes(
        self, plan: QueryPlan, result: PlanResult, wheres: list[str], line_filter: bool
    ) -> None:
        where_any = " OR ".join(f"({w})" for w in wheres)
        if "gross_profit" in plan.metrics:
            channels = [str(r[0]) for r in self._run(channels_without_cost_query(where_any))]
            if channels:
                result.notes.append(f"chưa gồm {', '.join(channels)} (thiếu giá vốn)")
        if "revenue" in plan.metrics and is_line_level("revenue", plan.group_by, line_filter):
            extra = self._run(orders_with_extra_amount_query(where_any, line_filter=line_filter))
            if extra and isinstance(extra[0][0], int) and extra[0][0] > 0:
                result.notes.append(PRODUCT_REVENUE_NOTE)

    # ── §9 forecast ──
    def _forecast(self) -> PlanResult:
        sql = metric_query("revenue", dimensions=("month",))
        months = {str(row[0]): float(_number(row[1]) or 0.0) for row in self._run(sql)}
        anchor_month = (self._anchor.year, self._anchor.month)
        month_end = date(
            self._anchor.year + (self._anchor.month == 12), self._anchor.month % 12 + 1, 1
        )
        is_full = (month_end - self._anchor).days == 1
        last_full = anchor_month if is_full else _shift(anchor_month, -1)
        target = _shift(anchor_month, 1)

        def key(month: tuple[int, int]) -> str:
            return f"{month[0]:04d}-{month[1]:02d}"

        last3 = [key(_shift(last_full, -i)) for i in range(3)]
        if not all(m in months for m in last3):
            return PlanResult(kind="no_data", message="chưa đủ 3 tháng dữ liệu để dự báo")
        average = sum(months[m] for m in last3) / 3
        last12 = [key(_shift(last_full, -i)) for i in range(12)]
        same_last_year = key(_shift(target, -12))
        notes = ["Đây là ước tính, sai số khoảng ±15%"]
        estimate = average
        if all(m in months for m in last12) and same_last_year in months:
            yearly_average = sum(months[m] for m in last12) / 12
            if yearly_average > 0:
                estimate = average * months[same_last_year] / yearly_average
        else:
            notes.append("Chưa đủ 12 tháng dữ liệu nên chưa tính yếu tố mùa vụ")
        target_label = f"{target[1]:02d}/{target[0]}"
        start = date(target[0], target[1], 1)
        end = date(target[0] + (target[1] == 12), target[1] % 12 + 1, 1)
        result = PlanResult(
            kind="answer",
            metrics=["revenue"],
            periods=[Period(f"tháng {target_label}", start, end.replace(day=1) - _ONE_DAY, False)],
            columns=[
                Column("month", "Tháng", "text"),
                Column("revenue", "Doanh thu dự báo", "money"),
                Column("low", "Thấp", "money"),
                Column("high", "Cao", "money"),
            ],
            rows=[
                {
                    "month": target_label,
                    "revenue": round(estimate),
                    "low": round(estimate * (1 - FORECAST_RANGE)),
                    "high": round(estimate * (1 + FORECAST_RANGE)),
                }
            ],
            notes=notes,
            sql=[sql],
            sources=[(ORDERS_VIEW, "TRUE")],
            used={ORDERS_VIEW: view_columns("revenue", ORDERS_VIEW)},
            is_estimate=True,
        )
        return result

    # ── custom_sql (ADR-0005 decision 4) ──
    def custom(self, sql: str) -> PlanResult:
        safe = validate_sql(sql)
        query = run_query(self._connection, safe)
        columns = [
            Column(name, name, "number" if _numeric_column(query.rows, i) else "text")
            for i, name in enumerate(query.columns)
        ]
        rows = [
            {column.key: _clean(row[i]) for i, column in enumerate(columns)} for row in query.rows
        ]
        return PlanResult(
            kind="answer",
            columns=columns,
            rows=rows,
            sql=[safe],
            truncated=query.truncated,
        )


_ONE_DAY = date(2000, 1, 2) - date(2000, 1, 1)


def _shift(month: tuple[int, int], delta: int) -> tuple[int, int]:
    index = month[0] * 12 + (month[1] - 1) + delta
    return index // 12, index % 12 + 1


def _numeric_column(rows: Sequence[tuple[object, ...]], index: int) -> bool:
    values = [row[index] for row in rows if row[index] is not None]
    return bool(values) and all(
        isinstance(v, (int, float)) and not isinstance(v, bool) for v in values
    )


_ROLE_TEXT = {
    "amount": "cột số tiền",
    "quantity": "cột số lượng",
    "cost": "cột giá vốn",
    "customer": "cột khách hàng",
    "status": "cột trạng thái đơn",
}


def _missing_text(roles: Sequence[str]) -> str:
    return "hãy tải file có " + ", ".join(_ROLE_TEXT.get(role, role) for role in roles)
