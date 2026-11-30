"""Where every view column comes from, and which rules apply (F08 "Xem cách tính").

`build_views` stores two small tables next to the views so the read-only Q&A path can name the
original tables and columns behind an answer and the workspace rules that changed it:

- `meta.semantic_lineage(view, row_table, view_column, origin_table, origin_label, origin_column)`
- `meta.semantic_rules(origin_table, rule_id, subject, option_label, affects)`
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass

from shopilot.db.connection import DuckDBConnection
from shopilot.semantic.model import FlatTable, LineTable, OrderTable, SalesSet, SemanticModel
from shopilot.semantic.views import LINES_VIEW, ORDERS_VIEW

LINEAGE_TABLE = "meta.semantic_lineage"
RULES_TABLE = "meta.semantic_rules"


@dataclass(frozen=True)
class LineageRow:
    view: str
    row_table: str
    view_column: str
    origin_table: str
    origin_column: str


def _pairs(
    view: str, row_table: str, origin: str, mapping: Iterable[tuple[str, str | None]]
) -> list[LineageRow]:
    return [
        LineageRow(view, row_table, view_column, origin, column)
        for view_column, column in mapping
        if column is not None
    ]


def _amount_columns(
    amount: str | None, quantity: str | None, price: str | None
) -> list[str | None]:
    return [amount] if amount is not None else [quantity, price]


def _order_rows(orders: OrderTable, lines: Sequence[LineTable]) -> list[LineageRow]:
    rows = _pairs(
        ORDERS_VIEW,
        orders.table,
        orders.table,
        [
            ("record_id", orders.record_id),
            ("event_date", orders.event_time),
            ("status", orders.status),
            ("customer", orders.customer),
            ("channel", orders.channel),
            ("order_amount", orders.amount),
        ],
    )
    if orders.amount is None:
        for line in lines:
            rows += _pairs(
                ORDERS_VIEW,
                orders.table,
                line.table,
                [
                    ("order_amount", column)
                    for column in _amount_columns(line.amount, line.quantity, line.unit_price)
                ],
            )
    return rows


def _line_rows(orders: OrderTable, line: LineTable) -> list[LineageRow]:
    from_order = _pairs(
        LINES_VIEW,
        line.table,
        orders.table,
        [
            ("event_date", orders.event_time),
            ("status", orders.status),
            ("customer", orders.customer),
            ("channel", orders.channel),
        ],
    )
    from_line = _pairs(
        LINES_VIEW,
        line.table,
        line.table,
        [
            ("record_id", line.record_id),
            ("product", line.product),
            ("category", line.category),
            ("quantity", line.quantity),
            ("unit_price", line.unit_price),
            ("cost", line.cost),
            *[
                ("line_amount", c)
                for c in _amount_columns(line.amount, line.quantity, line.unit_price)
            ],
        ],
    )
    return from_order + from_line


def _flat_rows(flat: FlatTable) -> list[LineageRow]:
    shared = [
        ("record_id", flat.record_id),
        ("event_date", flat.event_time),
        ("status", flat.status),
        ("customer", flat.customer),
        ("channel", flat.channel),
    ]
    line_amount = _amount_columns(
        None if flat.amount_is_order_total else flat.amount, flat.quantity, flat.unit_price
    )
    order_amount = (
        [flat.amount] if flat.amount_is_order_total or flat.amount is not None else line_amount
    )
    return _pairs(
        ORDERS_VIEW,
        flat.table,
        flat.table,
        [*shared, *[("order_amount", c) for c in order_amount]],
    ) + _pairs(
        LINES_VIEW,
        flat.table,
        flat.table,
        [
            *shared,
            ("product", flat.product),
            ("category", flat.category),
            ("quantity", flat.quantity),
            ("unit_price", flat.unit_price),
            ("cost", flat.cost),
            *[("line_amount", c) for c in line_amount],
        ],
    )


def lineage_rows(sales_set: SalesSet) -> list[LineageRow]:
    if sales_set.flat is not None:
        return _flat_rows(sales_set.flat)
    assert sales_set.orders is not None
    rows = _order_rows(sales_set.orders, sales_set.lines)
    for line in sales_set.lines:
        rows += _line_rows(sales_set.orders, line)
    return rows


def _rules(sales_set: SalesSet) -> list[tuple[str, str, str, str, str]]:
    tables: list[OrderTable | LineTable | FlatTable] = (
        [sales_set.flat] if sales_set.flat is not None else []
    )
    if sales_set.orders is not None:
        tables = [sales_set.orders, *sales_set.lines]
    return [
        (table.table, rule.id, rule.subject, rule.option_label, ",".join(rule.affects))
        for table in tables
        for rule in table.rules
    ]


def write_lineage(connection: DuckDBConnection, model: SemanticModel) -> None:
    connection.execute("CREATE SCHEMA IF NOT EXISTS meta")
    connection.execute(
        f"CREATE OR REPLACE TABLE {LINEAGE_TABLE} (view VARCHAR, row_table VARCHAR, "
        "view_column VARCHAR, origin_table VARCHAR, origin_label VARCHAR, origin_column VARCHAR)"
    )
    connection.execute(
        f"CREATE OR REPLACE TABLE {RULES_TABLE} (origin_table VARCHAR, rule_id VARCHAR, "
        "subject VARCHAR, option_label VARCHAR, affects VARCHAR)"
    )
    rows = [row for sales_set in model.sales_sets for row in lineage_rows(sales_set)]
    if rows:
        connection.executemany(
            f"INSERT INTO {LINEAGE_TABLE} VALUES (?, ?, ?, ?, ?, ?)",
            [
                (
                    r.view,
                    r.row_table,
                    r.view_column,
                    r.origin_table,
                    model.table_labels.get(r.origin_table, r.origin_table),
                    r.origin_column,
                )
                for r in rows
            ],
        )
    rules = [rule for sales_set in model.sales_sets for rule in _rules(sales_set)]
    if rules:
        connection.executemany(f"INSERT INTO {RULES_TABLE} VALUES (?, ?, ?, ?, ?)", rules)
