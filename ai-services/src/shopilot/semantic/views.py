"""Generate the semantic views `v_orders` and `v_tx` from a `SemanticModel` (ADR-0005, ADR-0006).

`v_orders` has one row per order and takes amounts only from order tables (or flat tables);
`v_tx` has one row per line and takes amounts only from line tables (or flat tables). No view adds
both, so nothing is counted twice.
"""

from __future__ import annotations

from collections.abc import Sequence

from shopilot.db.connection import DuckDBConnection
from shopilot.semantic.model import FlatTable, LineTable, OrderTable, SalesSet, SemanticModel

ORDERS_VIEW = "v_orders"
LINES_VIEW = "v_tx"
ROW_ID = "_row_id"

ORDER_COLUMNS = (
    "sales_set VARCHAR",
    "source_table VARCHAR",
    "source_row_id BIGINT",
    "record_id VARCHAR",
    "event_time TIMESTAMP",
    "event_date DATE",
    "status VARCHAR",
    "customer VARCHAR",
    "channel VARCHAR",
    "order_amount BIGINT",
    "extra_amount BIGINT",
)
LINE_COLUMNS = (
    "sales_set VARCHAR",
    "source_table VARCHAR",
    "source_row_id BIGINT",
    "record_id VARCHAR",
    "event_time TIMESTAMP",
    "event_date DATE",
    "status VARCHAR",
    "customer VARCHAR",
    "channel VARCHAR",
    "product VARCHAR",
    "category VARCHAR",
    "quantity DOUBLE",
    "unit_price BIGINT",
    "line_amount BIGINT",
    "cost BIGINT",
)


def ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def literal(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def _col(alias: str, column: str | None, cast: str) -> str:
    return (
        f"CAST(NULL AS {cast})"
        if column is None
        else f"TRY_CAST({alias}.{ident(column)} AS {cast})"
    )


def _text(alias: str, column: str | None) -> str:
    if column is None:
        return "CAST(NULL AS VARCHAR)"
    return f"NULLIF(trim(CAST({alias}.{ident(column)} AS VARCHAR)), '')"


def _status(alias: str, column: str | None) -> str:
    return "'completed'" if column is None else f"COALESCE({_text(alias, column)}, 'completed')"


def _channel(alias: str, column: str | None, default: str) -> str:
    return f"COALESCE({_text(alias, column)}, {literal(default)})"


def _product(alias: str, column: str | None, aliases: str | None) -> tuple[str, str]:
    """Product expression and the join that maps confirmed group members to the group name."""
    raw = _text(alias, column)
    if aliases is None or column is None:
        return raw, ""
    join = f" LEFT JOIN {ident(aliases)} pa ON pa.alias = {raw}"
    return f"COALESCE(pa.product, {raw})", join


def _line_amount(alias: str, amount: str | None, quantity: str | None, price: str | None) -> str:
    fallback = (
        f"CAST(round({_col(alias, quantity, 'DOUBLE')} * {_col(alias, price, 'DOUBLE')}) AS BIGINT)"
    )
    if amount is None:
        return fallback
    return f"COALESCE({_col(alias, amount, 'BIGINT')}, {fallback})"


def _order_projection(orders: OrderTable, default_channel: str) -> str:
    return (
        f"SELECT o.{ident(ROW_ID)} AS source_row_id, {_text('o', orders.record_id)} AS record_id, "
        f"{_col('o', orders.event_time, 'TIMESTAMP')} AS event_time, "
        f"{_status('o', orders.status)} AS status, {_text('o', orders.customer)} AS customer, "
        f"{_channel('o', orders.channel, default_channel)} AS channel, "
        f"{_col('o', orders.amount, 'BIGINT')} AS amount "
        f"FROM {ident(orders.table)} o"
    )


def _line_totals(lines: Sequence[LineTable]) -> str:
    parts = [
        f"SELECT {_text('l', line.record_id)} AS record_id, "
        f"{_line_amount('l', line.amount, line.quantity, line.unit_price)} AS line_amount "
        f"FROM {ident(line.table)} l"
        for line in lines
    ]
    union = " UNION ALL ".join(parts)
    return f"SELECT record_id, sum(line_amount) AS line_total FROM ({union}) GROUP BY record_id"


def _linked_orders_sql(sales_set: SalesSet, orders: OrderTable) -> str:
    projection = _order_projection(orders, sales_set.default_channel)
    if sales_set.lines:
        totals = _line_totals(sales_set.lines)
        joined = f"({projection}) o LEFT JOIN ({totals}) t ON t.record_id = o.record_id"
        line_total = "t.line_total"
    else:
        joined = f"({projection}) o"
        line_total = "CAST(NULL AS BIGINT)"
    gap = f"(o.amount - {line_total})"
    excluded = (
        f"CASE WHEN {gap} IN ({', '.join(str(int(value)) for value in orders.excluded_gaps)}) "
        f"THEN {gap} ELSE 0 END"
        if orders.excluded_gaps
        else "0"
    )
    order_amount = f"COALESCE(o.amount - {excluded}, {line_total})"
    return (
        f"SELECT {literal(sales_set.id)} AS sales_set, {literal(orders.table)} AS source_table, "
        "o.source_row_id, o.record_id, o.event_time, CAST(o.event_time AS DATE) AS event_date, "
        "o.status, o.customer, o.channel, "
        f"CAST({order_amount} AS BIGINT) AS order_amount, "
        f"CAST(CASE WHEN {line_total} IS NULL THEN 0 "
        f"ELSE greatest({order_amount} - {line_total}, 0) END AS BIGINT) AS extra_amount "
        f"FROM {joined}"
    )


def _linked_lines_sql(sales_set: SalesSet, orders: OrderTable, aliases: str | None) -> list[str]:
    projection = _order_projection(orders, sales_set.default_channel)
    parts: list[str] = []
    for line in sales_set.lines:
        product, join = _product("l", line.product, aliases)
        parts.append(
            f"SELECT {literal(sales_set.id)} AS sales_set, {literal(line.table)} AS source_table, "
            f"l.{ident(ROW_ID)} AS source_row_id, o.record_id, o.event_time, "
            "CAST(o.event_time AS DATE) AS event_date, o.status, o.customer, o.channel, "
            f"{product} AS product, {_text('l', line.category)} AS category, "
            f"{_col('l', line.quantity, 'DOUBLE')} AS quantity, "
            f"{_col('l', line.unit_price, 'BIGINT')} AS unit_price, "
            f"{_line_amount('l', line.amount, line.quantity, line.unit_price)} AS line_amount, "
            f"{_col('l', line.cost, 'BIGINT')} AS cost "
            f"FROM {ident(line.table)} l "
            f"JOIN ({projection}) o ON o.record_id = {_text('l', line.record_id)}{join}"
        )
    return parts


def _flat_line_amount(flat: FlatTable) -> str:
    if flat.amount_is_order_total:
        return _line_amount("f", None, flat.quantity, flat.unit_price)
    return _line_amount("f", flat.amount, flat.quantity, flat.unit_price)


def _flat_order_key(flat: FlatTable) -> str:
    if flat.record_id is None:
        return f"CAST(f.{ident(ROW_ID)} AS VARCHAR)"
    return f"COALESCE({_text('f', flat.record_id)}, CAST(f.{ident(ROW_ID)} AS VARCHAR))"


def _flat_lines_sql(sales_set: SalesSet, flat: FlatTable, aliases: str | None) -> str:
    product, join = _product("f", flat.product, aliases)
    return (
        f"SELECT {literal(sales_set.id)} AS sales_set, {literal(flat.table)} AS source_table, "
        f"f.{ident(ROW_ID)} AS source_row_id, {_flat_order_key(flat)} AS record_id, "
        f"{_col('f', flat.event_time, 'TIMESTAMP')} AS event_time, "
        f"CAST({_col('f', flat.event_time, 'TIMESTAMP')} AS DATE) AS event_date, "
        f"{_status('f', flat.status)} AS status, {_text('f', flat.customer)} AS customer, "
        f"{_channel('f', flat.channel, sales_set.default_channel)} AS channel, "
        f"{product} AS product, {_text('f', flat.category)} AS category, "
        f"{_col('f', flat.quantity, 'DOUBLE')} AS quantity, "
        f"{_col('f', flat.unit_price, 'BIGINT')} AS unit_price, "
        f"{_flat_line_amount(flat)} AS line_amount, {_col('f', flat.cost, 'BIGINT')} AS cost "
        f"FROM {ident(flat.table)} f{join}"
    )


def _flat_orders_sql(sales_set: SalesSet, flat: FlatTable) -> str:
    amount = (
        f"max({_col('f', flat.amount, 'BIGINT')})"
        if flat.amount_is_order_total
        else f"sum({_flat_line_amount(flat)})"
    )
    return (
        f"SELECT {literal(sales_set.id)} AS sales_set, {literal(flat.table)} AS source_table, "
        f"min(f.{ident(ROW_ID)}) AS source_row_id, {_flat_order_key(flat)} AS record_id, "
        f"min({_col('f', flat.event_time, 'TIMESTAMP')}) AS event_time, "
        f"CAST(min({_col('f', flat.event_time, 'TIMESTAMP')}) AS DATE) AS event_date, "
        f"any_value({_status('f', flat.status)}) AS status, "
        f"any_value({_text('f', flat.customer)}) AS customer, "
        f"any_value({_channel('f', flat.channel, sales_set.default_channel)}) AS channel, "
        f"CAST({amount} AS BIGINT) AS order_amount, CAST(0 AS BIGINT) AS extra_amount "
        f"FROM {ident(flat.table)} f GROUP BY {_flat_order_key(flat)}"
    )


def _empty(columns: Sequence[str]) -> str:
    selects = ", ".join(
        f"CAST(NULL AS {kind}) AS {name}" for name, kind in (c.split(" ") for c in columns)
    )
    return f"SELECT {selects} WHERE false"


def orders_view_sql(model: SemanticModel) -> str:
    parts: list[str] = []
    for sales_set in model.sales_sets:
        if sales_set.orders is not None:
            parts.append(_linked_orders_sql(sales_set, sales_set.orders))
        elif sales_set.flat is not None:
            parts.append(_flat_orders_sql(sales_set, sales_set.flat))
    body = " UNION ALL ".join(parts) if parts else _empty(ORDER_COLUMNS)
    return f"CREATE OR REPLACE VIEW {ORDERS_VIEW} AS {body}"


def lines_view_sql(model: SemanticModel) -> str:
    parts: list[str] = []
    for sales_set in model.sales_sets:
        if sales_set.orders is not None:
            parts.extend(
                _linked_lines_sql(sales_set, sales_set.orders, model.product_aliases_table)
            )
        elif sales_set.flat is not None:
            parts.append(_flat_lines_sql(sales_set, sales_set.flat, model.product_aliases_table))
    body = " UNION ALL ".join(parts) if parts else _empty(LINE_COLUMNS)
    return f"CREATE OR REPLACE VIEW {LINES_VIEW} AS {body}"


def build_views(connection: DuckDBConnection, model: SemanticModel) -> None:
    """(Re)create `v_orders` and `v_tx`; called after imports, confirmations, merges and rules."""
    connection.execute(orders_view_sql(model))
    connection.execute(lines_view_sql(model))
    from shopilot.semantic.lineage import write_lineage

    write_lineage(connection, model)


def order_amount_is_total(
    connection: DuckDBConnection, table: str, record_id: str, amount: str
) -> bool:
    """§4: `amount` is the order total when it is identical on every row of each multi-row order."""
    row = connection.execute(
        f"SELECT count(*) FILTER (WHERE n > 1), count(*) FILTER (WHERE n > 1 AND d = 1) FROM ("
        f"SELECT count(*) AS n, count(DISTINCT {ident(amount)}) AS d FROM {ident(table)} "
        f"GROUP BY {ident(record_id)})"
    ).fetchone()
    if row is None:
        return False
    multi, constant = int(row[0]), int(row[1])
    return multi > 0 and multi == constant
