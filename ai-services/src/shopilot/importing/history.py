"""Overwritten rows, kept so that deleting a batch can restore them (domains §4, ADR-0012).

When a batch overwrites rows of earlier batches (same `record_id`, and `product` if present), the
old rows move from `main.<table>` to `history.<table>` with the overwriting batch in
`_superseded_by` and their key in `_key_record` / `_key_product`. Nothing reads `history` except
this module: views, catalog, Q&A and row counts only see `main`.

Deleting batch X then:
1. hands the rows X overwrote to whichever batch overwrote X's own rows with the same key,
2. drops X's own kept rows,
3. deletes X's live rows and moves the rows X overwrote back into `main`.
"""

from __future__ import annotations

from collections.abc import Sequence

from shopilot.db.connection import DuckDBConnection

HISTORY_SCHEMA = "history"
SUPERSEDED_BY = "_superseded_by"
KEY_RECORD = "_key_record"
KEY_PRODUCT = "_key_product"
_HISTORY_COLUMNS = (SUPERSEDED_BY, KEY_RECORD, KEY_PRODUCT)


def quote(identifier: str) -> str:
    return '"' + identifier.replace('"', '""') + '"'


def record_key_sql(column: str) -> str:
    """Normalized `record_id` of a row, as the overwrite rule compares it."""
    return f"NULLIF(trim(CAST({quote(column)} AS VARCHAR)), '')"


def product_key_sql(column: str | None) -> str:
    """Normalized `product` of a row ('' for tables keyed on `record_id` alone)."""
    if column is None:
        return "''"
    return f"COALESCE(trim(CAST({quote(column)} AS VARCHAR)), '')"


def _main(physical_name: str) -> str:
    return f"main.{quote(physical_name)}"


def _history(physical_name: str) -> str:
    return f"{HISTORY_SCHEMA}.{quote(physical_name)}"


def _column_types(connection: DuckDBConnection, schema: str, table: str) -> dict[str, str]:
    rows = connection.execute(
        "SELECT column_name, data_type FROM information_schema.columns "
        "WHERE table_schema = ? AND table_name = ? ORDER BY ordinal_position",
        [schema, table],
    ).fetchall()
    return {str(name): str(kind) for name, kind in rows}


def has_history(connection: DuckDBConnection, physical_name: str) -> bool:
    return bool(_column_types(connection, HISTORY_SCHEMA, physical_name))


def _ensure_history_table(connection: DuckDBConnection, physical_name: str) -> None:
    """Create `history.<table>` like `main.<table>`, and follow any column turned into text."""
    connection.execute(f"CREATE SCHEMA IF NOT EXISTS {HISTORY_SCHEMA}")
    if not has_history(connection, physical_name):
        connection.execute(
            f"CREATE TABLE {_history(physical_name)} AS "
            f"SELECT *, CAST(NULL AS VARCHAR) AS {quote(SUPERSEDED_BY)}, "
            f"CAST(NULL AS VARCHAR) AS {quote(KEY_RECORD)}, "
            f"CAST(NULL AS VARCHAR) AS {quote(KEY_PRODUCT)} "
            f"FROM {_main(physical_name)} WHERE false"
        )
        return
    kept = _column_types(connection, HISTORY_SCHEMA, physical_name)
    for name, kind in _column_types(connection, "main", physical_name).items():
        if name in kept and kept[name] != kind:
            # Columns only ever widen to text (commit.py), so text holds every kept value.
            connection.execute(
                f"ALTER TABLE {_history(physical_name)} ALTER COLUMN {quote(name)} "
                "SET DATA TYPE VARCHAR"
            )


def supersede_keys(
    connection: DuckDBConnection,
    physical_name: str,
    *,
    record_column: str,
    product_column: str | None,
    batch_id: str,
    keys: Sequence[tuple[str, str]],
) -> None:
    """Move earlier batches' rows with these (record_id, product) keys into history."""
    if not keys:
        return
    _ensure_history_table(connection, physical_name)
    connection.execute(
        "CREATE OR REPLACE TEMP TABLE _replaced_keys (record_id VARCHAR, product VARCHAR)"
    )
    connection.executemany("INSERT INTO _replaced_keys VALUES (?, ?)", [list(k) for k in keys])
    record = record_key_sql(record_column)
    product = product_key_sql(product_column)
    match = (
        f'"_batch_id" <> ? AND ({record}, {product}) IN '
        "(SELECT record_id, product FROM _replaced_keys)"
    )
    columns = list(_column_types(connection, "main", physical_name))
    quoted = ", ".join(quote(name) for name in columns)
    connection.execute(
        f"INSERT INTO {_history(physical_name)} "
        f"({quoted}, {', '.join(quote(c) for c in _HISTORY_COLUMNS)}) "
        f"SELECT {quoted}, ?, {record}, {product} FROM {_main(physical_name)} WHERE {match}",
        [batch_id, batch_id],
    )
    connection.execute(f"DELETE FROM {_main(physical_name)} WHERE {match}", [batch_id])
    connection.execute("DROP TABLE _replaced_keys")


def batch_history_rows(connection: DuckDBConnection, physical_name: str, batch_id: str) -> int:
    """Kept rows that belong to, or were overwritten by, the batch."""
    if not has_history(connection, physical_name):
        return 0
    row = connection.execute(
        f'SELECT count(*) FROM {_history(physical_name)} WHERE "_batch_id" = ? '
        f"OR {quote(SUPERSEDED_BY)} = ?",
        [batch_id, batch_id],
    ).fetchone()
    return 0 if row is None else int(row[0])


def delete_batch_rows(connection: DuckDBConnection, physical_name: str, batch_id: str) -> None:
    """Remove the batch's rows and restore what it overwrote (caller holds the transaction)."""
    main = _main(physical_name)
    if not has_history(connection, physical_name):
        connection.execute(f'DELETE FROM {main} WHERE "_batch_id" = ?', [batch_id])
        return
    history = _history(physical_name)
    by, key_record, key_product = (quote(c) for c in _HISTORY_COLUMNS)
    # 1. Rows X overwrote whose key X's own rows later lost to batch Z now count as overwritten
    #    by Z: when Z is deleted they come back, since X is gone.
    connection.execute(
        f"""
        UPDATE {history} AS kept SET {by} = later.next_by
        FROM (
            SELECT {key_record} AS k_record, {key_product} AS k_product, min({by}) AS next_by
            FROM {history} WHERE "_batch_id" = ? GROUP BY ALL
        ) AS later
        WHERE kept.{by} = ? AND kept.{key_record} = later.k_record
          AND kept.{key_product} = later.k_product
        """,
        [batch_id, batch_id],
    )
    # 2. X's own overwritten rows go with X.
    connection.execute(f'DELETE FROM {history} WHERE "_batch_id" = ?', [batch_id])
    # 3. X's live rows go; the rows X overwrote come back.
    connection.execute(f'DELETE FROM {main} WHERE "_batch_id" = ?', [batch_id])
    columns = [
        name
        for name in _column_types(connection, "main", physical_name)
        if name not in _HISTORY_COLUMNS
    ]
    quoted = ", ".join(quote(name) for name in columns)
    connection.execute(
        f"INSERT INTO {main} ({quoted}) SELECT {quoted} FROM {history} WHERE {by} = ?",
        [batch_id],
    )
    connection.execute(f"DELETE FROM {history} WHERE {by} = ?", [batch_id])


def drop_history(connection: DuckDBConnection, physical_name: str) -> None:
    connection.execute(f"DROP TABLE IF EXISTS {_history(physical_name)}")
