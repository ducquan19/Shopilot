"""Manage data (F06): tables with their catalog entry, first rows, import batches, deletions."""

from __future__ import annotations

import json
from datetime import date, datetime
from decimal import Decimal
from typing import Any, cast

from shopilot.catalog.semantic import CatalogTable, load_catalog
from shopilot.db.connection import DuckDBConnection
from shopilot.importing.history import batch_history_rows, delete_batch_rows, drop_history
from shopilot.importing.store import ensure_import_schema
from shopilot.semantic.views import ident

SYSTEM_COLUMNS = ("_row_id", "_batch_id", "_source_file")
MONEY_ROLES = frozenset({"amount", "unit_price", "cost"})
MAX_ROWS = 50


def _data_type(duckdb_type: str, role: str | None) -> str:
    """Contract `DataType` of a stored column."""
    if role in MONEY_ROLES:
        return "money"
    kind = duckdb_type.upper()
    if kind.startswith("TIMESTAMP"):
        return "datetime"
    if kind == "DATE":
        return "date"
    if kind == "BOOLEAN":
        return "boolean"
    if kind in {"BIGINT", "INTEGER", "SMALLINT", "TINYINT", "HUGEINT", "UBIGINT"}:
        return "integer"
    if kind.startswith(("DOUBLE", "FLOAT", "DECIMAL", "REAL")):
        return "decimal"
    return "text"


def _column_types(connection: DuckDBConnection, table: CatalogTable) -> dict[str, str]:
    rows = connection.execute(
        "SELECT column_name, data_type FROM information_schema.columns "
        "WHERE table_schema = 'main' AND table_name = ?",
        [table.physical_name],
    ).fetchall()
    return {str(name): str(kind) for name, kind in rows}


def _relationships(connection: DuckDBConnection) -> dict[str, list[dict[str, str]]]:
    exists = connection.execute(
        "SELECT count(*) FROM information_schema.tables "
        "WHERE table_schema = 'meta' AND table_name = 'relationships'"
    ).fetchone()
    if not exists or not exists[0]:
        return {}
    links: dict[str, list[dict[str, str]]] = {}
    for from_table, from_column, to_table, to_column in connection.execute(
        "SELECT from_table_id, from_column, to_table_id, to_column FROM meta.relationships"
    ).fetchall():
        links.setdefault(str(from_table), []).append(
            {"column": str(from_column), "toTableId": str(to_table), "toColumn": str(to_column)}
        )
    return links


def _date_range(
    connection: DuckDBConnection,
    table: CatalogTable,
    tables: dict[str, CatalogTable],
    links: dict[str, list[dict[str, str]]],
) -> dict[str, str] | None:
    """From the table's own time column, or for a line table from its order table (ADR-0006)."""
    time = table.role("event_time")
    if time is not None:
        expression = f"CAST(TRY_CAST(t.{ident(time)} AS TIMESTAMP) AS DATE)"
        source = f"main.{ident(table.physical_name)} t"
    else:
        link = next(iter(links.get(table.table_id, [])), None)
        order = tables.get(link["toTableId"]) if link else None
        order_time = order.role("event_time") if order else None
        if link is None or order is None or order_time is None:
            return None
        expression = f"CAST(TRY_CAST(o.{ident(order_time)} AS TIMESTAMP) AS DATE)"
        source = (
            f"main.{ident(table.physical_name)} t JOIN main.{ident(order.physical_name)} o "
            f"ON trim(CAST(o.{ident(link['toColumn'])} AS VARCHAR)) = "
            f"trim(CAST(t.{ident(link['column'])} AS VARCHAR))"
        )
    row = connection.execute(
        f"SELECT min({expression}), max({expression}) FROM {source}"
    ).fetchone()
    if row is None or row[0] is None or row[1] is None:
        return None
    return {"start": str(row[0]), "end": str(row[1])}


def list_tables(connection: DuckDBConnection) -> list[dict[str, Any]]:
    """`DataTable[]` for `GET /tables`."""
    ensure_import_schema(connection)
    catalog = load_catalog(connection)
    by_id = {table.table_id: table for table in catalog}
    links = _relationships(connection)
    counts = {
        str(table_id): int(count)
        for table_id, count in connection.execute(
            "SELECT table_id, row_count FROM meta.catalog_tables"
        ).fetchall()
    }
    result: list[dict[str, Any]] = []
    for table in catalog:
        types = _column_types(connection, table)
        result.append(
            {
                "id": table.table_id,
                "name": table.name,
                "sourceName": table.source_name,
                "kind": table.kind,
                "rowCount": counts.get(table.table_id, 0),
                "dateRange": _date_range(connection, table, by_id, links),
                "columns": [
                    {
                        "name": column,
                        "dataType": _data_type(
                            types.get(column, "VARCHAR"), table.roles.get(column)
                        ),
                        "role": table.roles.get(column),
                        "description": None,
                    }
                    for column in table.columns
                ],
                "relationships": links.get(table.table_id, []),
            }
        )
    return result


FORMATS = {
    "money": "money",
    "integer": "number",
    "decimal": "number",
    "date": "date",
    "datetime": "datetime",
}


def _cell(value: object) -> object:
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def table_rows(
    connection: DuckDBConnection, table_id: str, limit: int = MAX_ROWS
) -> dict[str, Any] | None:
    """`RowSet` of the first rows of a table (in import order), or None when unknown."""
    ensure_import_schema(connection)
    table = next((t for t in load_catalog(connection) if t.table_id == table_id), None)
    if table is None:
        return None
    types = _column_types(connection, table)
    columns = [c for c in table.columns if c not in SYSTEM_COLUMNS]
    keys = [f"c{index}" for index in range(len(columns))]
    select = ", ".join(ident(column) for column in columns)
    rows = connection.execute(
        f"SELECT {select} FROM main.{ident(table.physical_name)} ORDER BY _row_id LIMIT ?",
        [max(1, min(limit, MAX_ROWS))],
    ).fetchall()
    return {
        "columns": [
            {
                "key": key,
                "label": column,
                "format": FORMATS.get(
                    _data_type(types.get(column, "VARCHAR"), table.roles.get(column)), "text"
                ),
            }
            for key, column in zip(keys, columns, strict=True)
        ],
        "rows": [{key: _cell(value) for key, value in zip(keys, row, strict=True)} for row in rows],
    }


def list_batches(connection: DuckDBConnection) -> list[dict[str, Any]]:
    """`ImportBatchSummary[]`, newest first."""
    ensure_import_schema(connection)
    summaries: list[dict[str, Any]] = []
    for batch_id, status, batch_json in connection.execute(
        "SELECT batch_id, status, batch_json FROM meta.import_batches "
        "ORDER BY created_at DESC, batch_id"
    ).fetchall():
        batch = json.loads(batch_json) if isinstance(batch_json, str) else batch_json
        fields = cast(dict[str, object], batch) if isinstance(batch, dict) else {}
        raw_names = fields.get("fileNames")
        names = cast(list[object], raw_names) if isinstance(raw_names, list) else []
        created = str(fields.get("createdAt", ""))
        summaries.append(
            {
                "id": str(batch_id),
                "status": str(status),
                "createdAt": created,
                "fileNames": [str(name) for name in names],
            }
        )
    return summaries


def delete_batch(connection: DuckDBConnection, batch_id: str) -> list[str] | None:
    """Remove every row the batch imported and restore the rows it overwrote (ADR-0012).

    Tables left empty are dropped from the catalog. Returns the ids of the tables that changed
    (event `ImportDeleted`), or None when the batch is unknown.
    """
    ensure_import_schema(connection)
    found = connection.execute(
        "SELECT count(*) FROM meta.import_batches WHERE batch_id = ?", [batch_id]
    ).fetchone()
    if not found or not found[0]:
        return None
    changed: list[str] = []
    connection.execute("BEGIN TRANSACTION")
    try:
        for table in load_catalog(connection):
            table_name = f"main.{ident(table.physical_name)}"
            live = connection.execute(
                f"SELECT count(*) FROM {table_name} WHERE _batch_id = ?", [batch_id]
            ).fetchone()
            live_rows = 0 if live is None else int(live[0])
            if live_rows == 0 and not batch_history_rows(connection, table.physical_name, batch_id):
                continue
            changed.append(table.table_id)
            delete_batch_rows(connection, table.physical_name, batch_id)
            left = connection.execute(f"SELECT count(*) FROM {table_name}").fetchone()
            remaining = 0 if left is None else int(left[0])
            if remaining == 0:
                connection.execute(f"DROP TABLE {table_name}")
                drop_history(connection, table.physical_name)
                connection.execute(
                    "DELETE FROM meta.catalog_tables WHERE table_id = ?", [table.table_id]
                )
            else:
                connection.execute(
                    "UPDATE meta.catalog_tables SET row_count = ? WHERE table_id = ?",
                    [remaining, table.table_id],
                )
        connection.execute("DELETE FROM meta.staged_tables WHERE batch_id = ?", [batch_id])
        connection.execute("DELETE FROM meta.import_batches WHERE batch_id = ?", [batch_id])
        connection.execute("COMMIT")
    except Exception:
        connection.execute("ROLLBACK")
        raise
    return changed
