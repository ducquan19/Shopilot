"""Business overview (F09): KPIs, monthly revenue, top products and channel share.

Numbers come only from `semantic/metrics.py` and periods only from `qa/time.py::resolve_period`,
so the overview equals the chatbot's answer for the same metric and period (F09, ADR-0005).
"""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
from typing import Any, Literal

import duckdb

from shopilot.db.sandbox import open_sandbox, run_query
from shopilot.qa.execute import change
from shopilot.qa.profile import WorkspaceProfile, cached_profile
from shopilot.qa.time import (
    Anchor,
    Period,
    TimeExpr,
    TimeExprKind,
    align_to_partial,
    choose_anchor,
    range_status,
    resolve_period,
)
from shopilot.semantic.metrics import METRICS, MetricCode, metric_query, period_filter
from shopilot.semantic.views import LINES_VIEW, ORDERS_VIEW

OverviewPeriod = Literal["last_month", "this_quarter", "this_year", "all"]
OVERVIEW_PERIODS: tuple[OverviewPeriod, ...] = ("last_month", "this_quarter", "this_year", "all")

KPI_METRICS: tuple[MetricCode, ...] = ("revenue", "order_count", "aov", "units_sold")
MONEY_METRICS: frozenset[MetricCode] = frozenset({"revenue", "aov"})
TOP_PRODUCTS = 10

PERIOD_LABELS: dict[OverviewPeriod, str] = {
    "last_month": "tháng vừa rồi",
    "this_quarter": "quý này",
    "this_year": "năm nay",
    "all": "toàn bộ",
}
PREVIOUS_KINDS: dict[OverviewPeriod, tuple[TimeExprKind, str]] = {
    "this_quarter": ("last_quarter", "quý trước"),
    "this_year": ("last_year", "năm ngoái"),
}
ROLE_REASONS = {
    "amount": "Chưa có cột số tiền",
    "quantity": "Chưa có cột số lượng",
}


def parse_period(value: str) -> OverviewPeriod | None:
    """The `period` query value, or None when it is not one of the contract values."""
    for key in OVERVIEW_PERIODS:
        if key == value:
            return key
    return None


def _period_json(period: Period) -> dict[str, Any]:
    return {
        "label": period.label,
        "start": period.start.isoformat(),
        "end": period.end.isoformat(),
        "partial": period.partial,
    }


def _anchor_json(anchor: Anchor) -> dict[str, Any]:
    return {
        "date": anchor.date.isoformat(),
        "rule": anchor.rule,
        "dataEndsAt": anchor.data_ends_at.isoformat() if anchor.data_ends_at else None,
    }


def resolve_overview_period(key: OverviewPeriod, anchor: date, data_start: date) -> Period:
    return resolve_period(
        TimeExpr(kind=key, label=PERIOD_LABELS[key]), anchor, data_start=data_start
    )


def previous_period(
    key: OverviewPeriod, current: Period, anchor: date, data_start: date, data_end: date
) -> Period | None:
    """Same-length preceding period (contract `Kpi.previousValue`), or None if not comparable.

    A partial current period is compared with the same number of days from the start of the
    previous one (§7). A previous period not fully inside the data range is not compared.
    """
    if key == "all":
        return None
    if key == "last_month":
        before = current.start - timedelta(days=1)
        expr = TimeExpr(kind="month", label="tháng trước", month=before.month, year=before.year)
        previous = resolve_period(expr, anchor, data_start=data_start)
    else:
        kind, label = PREVIOUS_KINDS[key]
        previous = align_to_partial(
            current, resolve_period(TimeExpr(kind=kind, label=label), anchor, data_start=data_start)
        )
    if range_status(previous, data_start, data_end) != "inside":
        return None
    return previous


def _value(connection: duckdb.DuckDBPyConnection, code: MetricCode, period: Period) -> float | None:
    rows = run_query(connection, metric_query(code, where=period_filter(period.start, period.end)))
    value = rows.rows[0][-1] if rows.rows else None
    if value is None or isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


def _number(code: MetricCode, value: float | None) -> float | int | None:
    if value is None:
        return None
    if code in MONEY_METRICS or float(value).is_integer():
        return int(round(value))
    return value


def _kpis(
    connection: duckdb.DuckDBPyConnection,
    profile: WorkspaceProfile,
    current: Period,
    previous: Period | None,
) -> list[dict[str, Any]]:
    kpis: list[dict[str, Any]] = []
    for code in KPI_METRICS:
        missing = profile.missing_roles(code)
        kpi: dict[str, Any] = {
            "metric": code,
            "label": METRICS[code].label,
            "value": None,
            "previousValue": None,
            "changePct": None,
        }
        if missing:
            kpi["unavailableReason"] = ROLE_REASONS.get(missing[0], "Chưa có dữ liệu")
            kpis.append(kpi)
            continue
        value = _value(connection, code, current)
        before = _value(connection, code, previous) if previous else None
        _difference, pct = change(value, before)
        kpi["value"] = _number(code, value)
        kpi["previousValue"] = _number(code, before)
        kpi["changePct"] = None if pct is None else round(pct, 1)
        kpis.append(kpi)
    return kpis


def _grouped(
    connection: duckdb.DuckDBPyConnection,
    dimension: Literal["month", "product", "channel"],
    where: str = "TRUE",
) -> list[tuple[str, int]]:
    query = metric_query("revenue", where=where, dimensions=[dimension])
    rows = run_query(connection, query, max_rows=10_000).rows
    return [
        (str(key), int(round(float(value))))
        for key, value in rows
        if key is not None and isinstance(value, (int, float)) and not isinstance(value, bool)
    ]


def _months(rows: list[tuple[str, int]], start: date, end: date) -> list[tuple[str, int]]:
    """One item per month of the data range (contract `monthlyRevenue`), 0 without sales."""
    by_month = dict(rows)
    months: list[tuple[str, int]] = []
    year, month = start.year, start.month
    while (year, month) <= (end.year, end.month):
        key = f"{year:04d}-{month:02d}"
        months.append((key, by_month.get(key, 0)))
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)
    return months


def _has_views(connection: duckdb.DuckDBPyConnection) -> bool:
    rows = run_query(
        connection,
        "SELECT count(*) FROM information_schema.tables "
        f"WHERE table_schema = 'main' AND table_name IN ('{ORDERS_VIEW}', '{LINES_VIEW}')",
    ).rows
    return bool(rows) and rows[0][0] == 2


def _empty(today: date) -> dict[str, Any]:
    period = resolve_period(TimeExpr(kind="last_month", label=PERIOD_LABELS["last_month"]), today)
    return {
        "period": _period_json(period),
        "anchor": _anchor_json(Anchor(today, "today")),
        "kpis": [
            {
                "metric": code,
                "label": METRICS[code].label,
                "value": None,
                "previousValue": None,
                "changePct": None,
            }
            for code in KPI_METRICS
        ],
        "monthlyRevenue": [],
        "topProducts": [],
        "channelShare": [],
        "topRecommendations": [],
    }


def build_overview(
    connection: duckdb.DuckDBPyConnection,
    profile: WorkspaceProfile,
    key: OverviewPeriod,
    today: date,
) -> dict[str, Any]:
    if profile.is_empty or profile.data_start is None or profile.data_end is None:
        return _empty(today)
    start, end = profile.data_start, profile.data_end
    anchor = choose_anchor("", today=today, data_end=end)
    current = resolve_overview_period(key, anchor.date, start)
    previous = previous_period(key, current, anchor.date, start, end)
    where = period_filter(current.start, current.end)
    revenue_missing = bool(profile.missing_roles("revenue"))
    channels = [] if revenue_missing else _grouped(connection, "channel", where)
    channels.sort(key=lambda item: (-item[1], item[0]))
    total = sum(revenue for _channel, revenue in channels)
    products = [] if revenue_missing else _grouped(connection, "product", where)
    products.sort(key=lambda item: (-item[1], item[0]))
    monthly = [] if revenue_missing else _months(_grouped(connection, "month"), start, end)
    return {
        "period": _period_json(current),
        "anchor": _anchor_json(anchor),
        "kpis": _kpis(connection, profile, current, previous),
        "monthlyRevenue": [{"month": month, "revenue": revenue} for month, revenue in monthly],
        "topProducts": [
            {"name": name, "revenue": revenue} for name, revenue in products[:TOP_PRODUCTS]
        ],
        "channelShare": [
            {
                "channel": channel,
                "revenue": revenue,
                "sharePct": round(100.0 * revenue / total, 1) if total else 0.0,
            }
            for channel, revenue in channels
        ],
        # SHP-017 fills this with the 3 highest-impact recommendations.
        "topRecommendations": [],
    }


def overview(warehouse: Path, key: OverviewPeriod, today: date) -> dict[str, Any]:
    """Overview of a workspace warehouse; the empty overview when it has no data yet."""
    if not warehouse.exists():
        return _empty(today)
    connection = open_sandbox(warehouse)
    try:
        if not _has_views(connection):
            # A new workspace: the warehouse exists, nothing has been imported yet.
            return _empty(today)
        return build_overview(connection, cached_profile(connection, warehouse), key, today)
    finally:
        connection.close()
