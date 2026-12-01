"""The "Xem cách tính" trace and the source rows of an answer (F08).

Uses the lineage that `build_views` stores (`semantic/lineage.py`) to name the original tables
and columns behind the view columns an answer read, and the workspace rules of those tables.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from typing import Any

import duckdb

from shopilot.db.sandbox import SandboxError, run_query
from shopilot.qa.sql_guard import validate_sql
from shopilot.semantic.lineage import LINEAGE_TABLE, RULES_TABLE
from shopilot.semantic.metrics import METRICS, MetricCode
from shopilot.semantic.views import LINES_VIEW, ORDERS_VIEW, literal

MAX_SOURCE_ROWS = 50
BASE_COLUMNS = ("event_date", "status")
ORDER_LEVEL_COLUMNS: dict[MetricCode, tuple[str, ...]] = {
    "revenue": ("order_amount",),
    "order_count": ("record_id",),
    "aov": ("order_amount", "record_id"),
    "cancel_rate": ("record_id",),
    "return_rate": ("record_id",),
    "customer_count": ("customer",),
    "repeat_rate": ("customer", "record_id"),
}
LINE_LEVEL_COLUMNS: dict[MetricCode, tuple[str, ...]] = {
    "revenue": ("line_amount",),
    "order_count": ("record_id",),
    "units_sold": ("quantity",),
    "aov": ("line_amount", "record_id"),
    "cancel_rate": ("record_id",),
    "return_rate": ("record_id",),
    "customer_count": ("customer",),
    "gross_profit": ("line_amount", "quantity", "cost"),
}
STATUS_LABELS = {
    "completed": "Hoàn thành",
    "cancelled": "Đã hủy",
    "returned": "Trả hàng",
    "pending": "Đang chờ",
}
SOURCE_COLUMNS: dict[str, tuple[tuple[str, str, str], ...]] = {
    ORDERS_VIEW: (
        ("event_date", "Ngày", "date"),
        ("record_id", "Mã đơn", "text"),
        ("channel", "Kênh", "text"),
        ("status", "Trạng thái", "text"),
        ("order_amount", "Số tiền", "money"),
        ("source_table", "Bảng", "text"),
    ),
    LINES_VIEW: (
        ("event_date", "Ngày", "date"),
        ("record_id", "Mã đơn", "text"),
        ("channel", "Kênh", "text"),
        ("product", "Sản phẩm", "text"),
        ("quantity", "Số lượng", "number"),
        ("line_amount", "Thành tiền", "money"),
        ("status", "Trạng thái", "text"),
        ("source_table", "Bảng", "text"),
    ),
}


def view_columns(code: MetricCode, view: str, extra: Iterable[str] = ()) -> set[str]:
    """View columns a metric reads at a level, plus period, status and grouping/filter columns."""
    level = LINE_LEVEL_COLUMNS if view == LINES_VIEW else ORDER_LEVEL_COLUMNS
    return {*BASE_COLUMNS, *level.get(code, ()), *extra}


def _has_lineage(connection: duckdb.DuckDBPyConnection) -> bool:
    try:
        rows = run_query(
            connection,
            "SELECT count(*) FROM information_schema.tables "
            "WHERE table_schema = 'meta' AND table_name IN ('semantic_lineage', 'semantic_rules')",
        ).rows
    except SandboxError:
        return False
    return bool(rows) and rows[0][0] == 2


def build_trace(
    connection: duckdb.DuckDBPyConnection,
    *,
    periods: list[dict[str, Any]],
    metrics: list[MetricCode],
    sources: list[tuple[str, str]],
    used: Mapping[str, set[str]],
    sql: list[str],
) -> dict[str, Any]:
    # One count per view over all its conditions, so a row read for two periods counts once.
    conditions: dict[str, list[str]] = {}
    for view, where in sources:
        conditions.setdefault(view, []).append(f"({where})")
    counts: dict[tuple[str, str], int] = {}
    for view, wheres in conditions.items():
        query = validate_sql(
            f"SELECT source_table, count(*) FROM {view} WHERE {' OR '.join(wheres)} "
            "GROUP BY source_table"
        )
        for source_table, count in run_query(connection, query).rows:
            counts[(view, str(source_table))] = int(count) if isinstance(count, int) else 0
    tables: dict[str, dict[str, Any]] = {}
    rules: list[dict[str, str]] = []
    if _has_lineage(connection) and counts:
        lineage = run_query(
            connection,
            "SELECT view, row_table, view_column, origin_table, origin_label, origin_column "
            f"FROM {LINEAGE_TABLE}",
            max_rows=10_000,
        ).rows
        for view, row_table, view_column, origin, label, column in lineage:
            if (str(view), str(row_table)) not in counts:
                continue
            if str(view_column) not in used.get(str(view), set()):
                continue
            entry = tables.setdefault(
                str(origin), {"id": str(origin), "name": str(label), "columns": []}
            )
            if str(column) not in entry["columns"]:
                entry["columns"].append(str(column))
        if tables:
            names = ", ".join(literal(name) for name in tables)
            rule_rows = run_query(
                connection,
                f"SELECT rule_id, subject, option_label, affects FROM {RULES_TABLE} "
                f"WHERE origin_table IN ({names}) ORDER BY rule_id",
            ).rows
            read = {column for columns in used.values() for column in columns}
            rules = [
                {"id": str(r[0]), "subject": str(r[1]), "optionLabel": str(r[2])}
                for r in rule_rows
                if not str(r[3] or "") or read.intersection(str(r[3]).split(","))
            ]
    else:
        for view, table in counts:
            entry = tables.setdefault(table, {"id": table, "name": table, "columns": []})
            for column in sorted(used.get(view, set())):
                if column not in entry["columns"]:
                    entry["columns"].append(column)
    return {
        "periods": periods,
        "metrics": [
            {"code": code, "label": METRICS[code].label, "definition": METRICS[code].definition}
            for code in metrics
        ],
        "tables": list(tables.values()),
        "rules": rules,
        "sql": ";\n".join(sql),
        "rowCount": sum(counts.values()),
    }


def source_rows(
    connection: duckdb.DuckDBPyConnection, sources: list[tuple[str, str]]
) -> dict[str, Any]:
    """Up to 50 rows the answer read, from the first source view (F08 "Xem dữ liệu gốc")."""
    if not sources:
        return {"columns": [], "rows": []}
    view, where = sources[0]
    spec = SOURCE_COLUMNS[view]
    keys = ", ".join(key for key, _label, _format in spec)
    query = validate_sql(
        f"SELECT {keys} FROM {view} WHERE {where} ORDER BY event_date, record_id "
        f"LIMIT {MAX_SOURCE_ROWS}"
    )
    labels: dict[str, str] = {}
    if _has_lineage(connection):
        labels = {
            str(row[0]): str(row[1])
            for row in run_query(
                connection,
                f"SELECT DISTINCT row_table, origin_label FROM {LINEAGE_TABLE} "
                "WHERE row_table = origin_table",
            ).rows
        }
    rows: list[dict[str, Any]] = []
    for values in run_query(connection, query, max_rows=MAX_SOURCE_ROWS).rows:
        row: dict[str, Any] = {}
        for (key, _label, fmt), value in zip(spec, values, strict=True):
            if key == "status":
                row[key] = STATUS_LABELS.get(str(value), str(value))
            elif key == "source_table":
                row[key] = labels.get(str(value), str(value))
            elif fmt == "date" and value is not None:
                row[key] = str(value)
            elif isinstance(value, (int, float)) and not isinstance(value, bool):
                row[key] = value
            else:
                row[key] = None if value is None else str(value)
        rows.append(row)
    return {
        "columns": [{"key": key, "label": label, "format": fmt} for key, label, fmt in spec],
        "rows": rows,
    }
