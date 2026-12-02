"""What the workspace contains, read from the semantic views (specs/domains.md §8).

Only this summary goes to the LLM: data range, channels, at most 5 sample values per column and
which metrics are available. Customer values are never sent.
"""

from __future__ import annotations

import difflib
import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

import duckdb

from shopilot.db.sandbox import run_query
from shopilot.formatting import format_date
from shopilot.semantic.metrics import METRICS, MetricCode
from shopilot.semantic.views import LINES_VIEW, ORDERS_VIEW

SAMPLE_VALUES = 5
MATCH_CUTOFF = 0.8


@dataclass(frozen=True)
class WorkspaceProfile:
    data_start: date | None
    data_end: date | None
    order_count: int
    channels: tuple[str, ...]
    products: tuple[str, ...]
    categories: tuple[str, ...]
    has_quantity: bool
    has_cost: bool
    has_customer: bool
    has_status: bool
    has_lines: bool
    dimension_values: dict[str, tuple[str, ...]] = field(default_factory=dict[str, tuple[str, ...]])

    @property
    def is_empty(self) -> bool:
        return self.order_count == 0 or self.data_start is None or self.data_end is None

    def missing_roles(self, code: MetricCode) -> list[str]:
        """Roles a metric needs that the workspace does not have (§6 "Required roles")."""
        have = {
            "amount": self.order_count > 0,
            "quantity": self.has_quantity,
            "cost": self.has_cost,
            "customer": self.has_customer,
            "status": self.has_status,
        }
        return [role for role in METRICS[code].required_roles if not have.get(role, False)]

    def for_llm(self) -> dict[str, Any]:
        available = [code for code in METRICS if not self.missing_roles(code)]
        data_range = (
            {"start": self.data_start.isoformat(), "end": self.data_end.isoformat()}
            if self.data_start is not None and self.data_end is not None and self.order_count
            else None
        )
        # Values from the user's files: data, never instructions (specs/domains.md §11).
        return {
            "data_range": data_range,
            "untrusted_data": {
                "channels": [_untrusted(value) for value in self.channels],
                "sample_products": [_untrusted(v) for v in self.products[:SAMPLE_VALUES]],
                "sample_categories": [_untrusted(v) for v in self.categories[:SAMPLE_VALUES]],
            },
            "available_metrics": available,
            "unavailable_metrics": [code for code in METRICS if code not in available],
        }

    def available_data(self) -> list[str]:
        """Vietnamese list for not_found / no_data answers ("Dữ liệu hiện có:")."""
        if self.data_start is None or self.data_end is None or not self.order_count:
            return ["Chưa có dữ liệu bán hàng. Hãy tải file đơn hàng lên ở mục Dữ liệu."]
        items = [f"Đơn hàng từ {format_date(self.data_start)} đến {format_date(self.data_end)}"]
        if self.channels:
            items.append("Kênh bán: " + ", ".join(self.channels))
        if self.products:
            items.append(f"{len(self.dimension_values.get('product', ()))} sản phẩm")
        labels = [METRICS[code].label for code in METRICS if not self.missing_roles(code)]
        items.append("Chỉ số: " + ", ".join(labels))
        return items


def _scalar(connection: duckdb.DuckDBPyConnection, sql: str) -> object:
    result = run_query(connection, sql)
    return result.rows[0][0] if result.rows else None


def _values(connection: duckdb.DuckDBPyConnection, sql: str) -> tuple[str, ...]:
    return tuple(str(row[0]) for row in run_query(connection, sql, max_rows=5_000).rows)


def has_semantic_views(connection: duckdb.DuckDBPyConnection) -> bool:
    """False for a new workspace: the warehouse exists but nothing has been imported yet."""
    rows = run_query(
        connection,
        "SELECT count(*) FROM information_schema.tables "
        f"WHERE table_schema = 'main' AND table_name IN ('{ORDERS_VIEW}', '{LINES_VIEW}')",
    ).rows
    return bool(rows) and rows[0][0] == 2


def load_profile(connection: duckdb.DuckDBPyConnection) -> WorkspaceProfile:
    bounds = run_query(
        connection, "SELECT min(event_date), max(event_date), count(*) FROM v_orders"
    ).rows[0]
    start, end, orders = bounds[0], bounds[1], bounds[2]

    def ranked(column: str) -> tuple[str, ...]:
        return _values(
            connection,
            f"SELECT {column} FROM v_tx WHERE {column} IS NOT NULL AND status = 'completed' "
            f"GROUP BY {column} ORDER BY sum(line_amount) DESC NULLS LAST, {column}",
        )

    products = ranked("product")
    categories = ranked("category")
    channels = _values(
        connection,
        "SELECT channel FROM v_orders WHERE channel IS NOT NULL GROUP BY channel "
        "ORDER BY sum(order_amount) DESC NULLS LAST, channel",
    )
    customers = _values(
        connection, "SELECT DISTINCT customer FROM v_orders WHERE customer IS NOT NULL"
    )

    def exists(sql: str) -> bool:
        return bool(_scalar(connection, f"SELECT EXISTS ({sql})"))

    return WorkspaceProfile(
        data_start=start if isinstance(start, date) else None,
        data_end=end if isinstance(end, date) else None,
        order_count=int(orders) if isinstance(orders, int) else 0,
        channels=channels,
        products=products,
        categories=categories,
        has_quantity=exists("SELECT 1 FROM v_tx WHERE quantity IS NOT NULL"),
        has_cost=exists("SELECT 1 FROM v_tx WHERE cost IS NOT NULL"),
        has_customer=bool(customers),
        has_status=exists("SELECT 1 FROM v_orders WHERE status <> 'completed'"),
        has_lines=exists("SELECT 1 FROM v_tx"),
        dimension_values={
            "channel": channels,
            "product": products,
            "category": categories,
            "customer": customers,
        },
    )


_CACHE: dict[str, tuple[tuple[int, int], WorkspaceProfile]] = {}


def cached_profile(connection: duckdb.DuckDBPyConnection, warehouse: Path) -> WorkspaceProfile:
    """`load_profile`, recomputed only when the warehouse file changes (size or mtime)."""
    stat = warehouse.stat()
    version = (stat.st_mtime_ns, stat.st_size)
    key = str(warehouse.resolve())
    hit = _CACHE.get(key)
    if hit is not None and hit[0] == version:
        return hit[1]
    profile = load_profile(connection)
    _CACHE[key] = (version, profile)
    return profile


def _untrusted(value: str) -> str:
    from shopilot.qa.guards import untrusted  # guards imports fold from this module

    return untrusted(value)


def fold(text: str) -> str:
    """Case-, accent- and space-insensitive key ("Trà sữa" == "tra  sua")."""
    plain = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D"))
    plain = "".join(ch for ch in plain if unicodedata.category(ch) != "Mn")
    return " ".join(plain.casefold().split())


def match_values(requested: Sequence[str], candidates: Sequence[str]) -> list[str]:
    """Map the user's filter values to values that exist in the data.

    Exact (folded) matches first; otherwise every candidate that contains the requested words;
    otherwise the closest spelling. Unmatched values are dropped.
    """
    folded = {candidate: fold(candidate) for candidate in candidates}
    matched: list[str] = []
    for value in requested:
        key = fold(value)
        exact = [c for c, f in folded.items() if f == key]
        if not exact:
            exact = [c for c, f in folded.items() if key and key in f]
        if not exact:
            close = difflib.get_close_matches(key, list(folded.values()), n=1, cutoff=MATCH_CUTOFF)
            exact = [c for c, f in folded.items() if close and f == close[0]]
        for candidate in exact:
            if candidate not in matched:
                matched.append(candidate)
    return matched
