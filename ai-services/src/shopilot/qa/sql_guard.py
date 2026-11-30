"""Validate SQL before it reaches the sandbox (ADR-0005 "SQL" rules)."""

from __future__ import annotations

from collections.abc import Iterable

import sqlglot
from sqlglot import exp
from sqlglot.errors import ParseError

ALLOWED_TABLES = frozenset({"v_tx", "v_orders"})
RESULT_LIMIT = 1_001
FORBIDDEN_FUNCTIONS = frozenset(
    {
        "read_csv",
        "read_csv_auto",
        "read_parquet",
        "read_json",
        "read_json_auto",
        "read_json_objects",
        "read_ndjson",
        "read_text",
        "read_blob",
        "read_xlsx",
        "parquet_scan",
        "csv_scan",
        "sniff_csv",
        "glob",
        "query",
        "query_table",
        "getenv",
        "current_setting",
        "duckdb_settings",
        "duckdb_secrets",
        "duckdb_extensions",
        "duckdb_databases",
        "pragma_database_list",
    }
)
_FORBIDDEN_NODES: tuple[type[exp.Expression], ...] = (
    exp.Insert,
    exp.Update,
    exp.Delete,
    exp.Merge,
    exp.Create,
    exp.Drop,
    exp.Alter,
    exp.Command,
    exp.Set,
    exp.Pragma,
    exp.Copy,
    exp.Attach,
    exp.Detach,
    exp.Use,
    exp.Transaction,
    exp.Commit,
    exp.Rollback,
    exp.Into,
)


class UnsafeSqlError(ValueError):
    """The SQL is not a single read-only query over the allowlisted views."""


def _function_name(node: exp.Func) -> str:
    if isinstance(node, exp.Anonymous):
        return str(node.this).casefold()
    return type(node).sql_name().casefold()


def validate_sql(sql: str, *, allowed_tables: Iterable[str] = ALLOWED_TABLES) -> str:
    """Return the query with `LIMIT 1001` applied, or raise `UnsafeSqlError`."""
    allowed = {name.casefold() for name in allowed_tables}
    try:
        parsed = sqlglot.parse(sql, read="duckdb")  # pyright: ignore[reportUnknownMemberType]
        statements = [s for s in parsed if s is not None]
    except ParseError as error:
        raise UnsafeSqlError("unparsable SQL") from error
    if len(statements) != 1:
        raise UnsafeSqlError("exactly one statement is allowed")
    tree = statements[0]
    if not isinstance(tree, exp.Query):
        raise UnsafeSqlError("only SELECT / WITH queries are allowed")
    for node in tree.walk():
        if isinstance(node, _FORBIDDEN_NODES):
            raise UnsafeSqlError(f"forbidden statement: {type(node).__name__}")
        if isinstance(node, exp.Func) and _function_name(node) in FORBIDDEN_FUNCTIONS:
            raise UnsafeSqlError(f"forbidden function: {_function_name(node)}")
    cte_names = {cte.alias_or_name.casefold() for cte in tree.find_all(exp.CTE)}
    for table in tree.find_all(exp.Table):
        if not isinstance(table.this, exp.Identifier):
            raise UnsafeSqlError("table functions are not allowed")
        if table.args.get("db") or table.args.get("catalog"):
            raise UnsafeSqlError("qualified table names are not allowed")
        name = table.name.casefold()
        if name not in allowed and name not in cte_names:
            raise UnsafeSqlError(f"table not allowed: {table.name}")
    if tree.args.get("limit") is None:
        tree = tree.limit(RESULT_LIMIT)  # pyright: ignore[reportUnknownMemberType]
    return tree.sql(dialect="duckdb")  # pyright: ignore[reportUnknownMemberType]
