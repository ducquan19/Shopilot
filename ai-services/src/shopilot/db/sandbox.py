"""Locked-down, read-only query execution for Q&A (ADR-0005, specs/domains.md §8)."""

from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path

import duckdb

QUERY_TIMEOUT_SECONDS = 10.0
MAX_ROWS = 1_000


class SandboxError(RuntimeError):
    """The query failed or was stopped; never shown to users as is."""


class SandboxTimeout(SandboxError):
    pass


@dataclass(frozen=True)
class QueryResult:
    columns: list[str]
    rows: list[tuple[object, ...]]
    truncated: bool


def open_sandbox(database_path: Path) -> duckdb.DuckDBPyConnection:
    """Read-only connection without file or network access; its configuration is locked."""
    return duckdb.connect(
        str(database_path),
        read_only=True,
        config={
            "enable_external_access": False,
            "autoinstall_known_extensions": False,
            "autoload_known_extensions": False,
            "lock_configuration": True,
        },
    )


def run_query(
    connection: duckdb.DuckDBPyConnection,
    sql: str,
    *,
    timeout: float = QUERY_TIMEOUT_SECONDS,
    max_rows: int = MAX_ROWS,
) -> QueryResult:
    """Run one validated query with a timeout; return at most `max_rows` rows."""
    timer = threading.Timer(timeout, connection.interrupt)
    timer.start()
    try:
        cursor = connection.execute(sql)
        description = cursor.description or []
        rows = [tuple(row) for row in cursor.fetchmany(max_rows + 1)]
    except duckdb.InterruptException as error:
        raise SandboxTimeout("query timed out") from error
    except duckdb.Error as error:
        raise SandboxError(str(error)) from error
    finally:
        timer.cancel()
    return QueryResult(
        columns=[str(column[0]) for column in description],
        rows=rows[:max_rows],
        truncated=len(rows) > max_rows,
    )
