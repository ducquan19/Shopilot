"""Restricted MySQL/PostgreSQL SQL dump reader."""

from pathlib import Path

import sqlglot
from sqlglot import exp
from sqlglot.errors import ParseError

from shopilot.db.connection import DuckDBConnection, DuckDBError, connect
from shopilot.importing.limits import (
    MAX_ROWS_PER_WORKSPACE,
    UNREADABLE_FILE_MESSAGE,
    ImportFileError,
    validate_row_limit,
)
from shopilot.importing.models import RawTable
from shopilot.importing.normalize import normalize_table

FORBIDDEN_SQL_MESSAGE = "File SQL chỉ được chứa CREATE TABLE và INSERT"
_EXTERNAL_READ_FUNCTIONS = frozenset(
    {
        "CSV_SCAN",
        "GLOB",
        "PARQUET_SCAN",
        "QUERY",
        "QUERY_TABLE",
        "READ_BLOB",
        "READ_CSV",
        "READ_CSV_AUTO",
        "READ_JSON",
        "READ_JSON_AUTO",
        "READ_NDJSON",
        "READ_PARQUET",
        "READ_TEXT",
    }
)


def _parse_dump(text: str) -> list[exp.Expression]:
    parse_errors: list[ParseError] = []
    for dialect in ("mysql", "postgres"):
        try:
            statements: list[exp.Expression | None] = sqlglot.parse(text, read=dialect)  # type: ignore[reportUnknownMemberType]
        except ParseError as error:
            parse_errors.append(error)
            continue
        parsed = [statement for statement in statements if statement is not None]
        if not parsed:
            raise ImportFileError(UNREADABLE_FILE_MESSAGE)
        return parsed
    raise ImportFileError(FORBIDDEN_SQL_MESSAGE) from parse_errors[-1]


def _validate_statement(statement: exp.Expression) -> None:
    if isinstance(statement, exp.Create):
        target = statement.this
        if isinstance(target, exp.Schema):
            target = target.this
        if not isinstance(target, exp.Table) or statement.expression is not None:
            raise ImportFileError(FORBIDDEN_SQL_MESSAGE)
    elif isinstance(statement, exp.Insert):
        if (
            not isinstance(statement.expression, exp.Values)
            or next(statement.find_all(exp.Func), None) is not None
        ):
            raise ImportFileError(FORBIDDEN_SQL_MESSAGE)
    else:
        raise ImportFileError(FORBIDDEN_SQL_MESSAGE)
    if any(
        function.sql_name() in _EXTERNAL_READ_FUNCTIONS for function in statement.find_all(exp.Func)
    ):
        raise ImportFileError(FORBIDDEN_SQL_MESSAGE)


def _localize_table_names(statement: exp.Expression) -> None:
    for table in statement.find_all(exp.Table):
        table.set("db", None)
        table.set("catalog", None)


def _read_tables(connection: DuckDBConnection, source_file: str, row_limit: int) -> list[RawTable]:
    table_names = [
        row[0]
        for row in connection.execute(
            "SELECT table_name FROM information_schema.tables "
            "WHERE table_schema = 'main' AND table_type = 'BASE TABLE' "
            "ORDER BY table_name"
        ).fetchall()
    ]
    incoming_rows = 0
    for table_name in table_names:
        escaped_name = table_name.replace('"', '""')
        row_count_result = connection.execute(f'SELECT COUNT(*) FROM "{escaped_name}"').fetchone()
        if row_count_result is None:
            raise ImportFileError(UNREADABLE_FILE_MESSAGE)
        incoming_rows += int(row_count_result[0])
        validate_row_limit(incoming_rows, row_limit)

    tables: list[RawTable] = []
    for table_name in table_names:
        escaped_name = table_name.replace('"', '""')
        cursor = connection.execute(f'SELECT * FROM "{escaped_name}"')
        headers = [description[0] for description in cursor.description or []]
        rows = [list(row) for row in cursor.fetchall()]
        tables.append(
            normalize_table(
                name=table_name,
                source_file=source_file,
                sheet_name=None,
                headers=headers,
                rows=rows,
            )
        )
    return tables


def read_sql(
    path: Path,
    *,
    source_file: str | None = None,
    row_limit: int = MAX_ROWS_PER_WORKSPACE,
) -> list[RawTable]:
    try:
        text = path.read_text(encoding="utf-8-sig")
    except (OSError, UnicodeError) as error:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE) from error
    if not text.strip():
        raise ImportFileError(UNREADABLE_FILE_MESSAGE)

    statements = _parse_dump(text)
    incoming_rows = 0
    for statement in statements:
        _validate_statement(statement)
        if isinstance(statement, exp.Insert):
            values = statement.expression
            if not isinstance(values, exp.Values):
                raise ImportFileError(FORBIDDEN_SQL_MESSAGE)
            incoming_rows += len(values.expressions)
            validate_row_limit(incoming_rows, row_limit)
        _localize_table_names(statement)

    connection = connect(Path(":memory:"))
    try:
        for statement in statements:
            translated = statement.sql(dialect="duckdb")  # type: ignore[reportUnknownMemberType]
            connection.execute(translated)
        tables = _read_tables(connection, source_file or path.name, row_limit)
    except DuckDBError as error:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE) from error
    finally:
        connection.close()
    if not tables:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE)
    return tables
