from pathlib import Path

import pytest

from shopilot.db.connection import connect
from shopilot.db.sandbox import SandboxError, SandboxTimeout, open_sandbox, run_query
from shopilot.qa.sql_guard import UnsafeSqlError, validate_sql


@pytest.fixture
def warehouse(tmp_path: Path) -> Path:
    path = tmp_path / "warehouse.duckdb"
    connection = connect(path)
    connection.execute("CREATE TABLE t_secret (x INTEGER); INSERT INTO t_secret VALUES (42)")
    connection.execute("CREATE VIEW v_tx AS SELECT range AS n FROM range(5000)")
    connection.execute("CREATE VIEW v_orders AS SELECT 1 AS n")
    connection.close()
    return path


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT * FROM read_csv('/etc/passwd')",
        "SELECT * FROM read_csv_auto('C:/Windows/win.ini')",
        "SELECT * FROM 'data.csv'",
        "ATTACH 'other.duckdb' AS other",
        "COPY v_tx TO 'out.csv'",
        "SET enable_external_access = true",
        "INSTALL httpfs",
        "LOAD httpfs",
        "SELECT 1; SELECT 2",
        "DROP VIEW v_tx",
        "INSERT INTO v_orders VALUES (1)",
        "CREATE TABLE x AS SELECT * FROM v_tx",
        "SELECT * FROM t_secret",
        "SELECT * FROM main.v_tx",
        "SELECT * FROM v_tx UNION ALL SELECT x FROM t_secret",
        "SELECT getenv('OPENAI_API_KEY')",
        "SELECT * FROM glob('*')",
        "PRAGMA database_list",
        "WITH t AS (SELECT * FROM t_secret) SELECT * FROM t",
    ],
)
def test_unsafe_sql_is_rejected(sql: str) -> None:
    with pytest.raises(UnsafeSqlError):
        validate_sql(sql)


def test_safe_query_gets_a_row_limit() -> None:
    sql = validate_sql("WITH m AS (SELECT n FROM v_tx) SELECT count(*) FROM m")
    assert "LIMIT 1001" in sql


def test_sandbox_blocks_file_access_even_without_the_guard(warehouse: Path) -> None:
    connection = open_sandbox(warehouse)
    try:
        with pytest.raises(SandboxError):
            run_query(connection, "SELECT * FROM read_csv('/etc/passwd')")
        with pytest.raises(SandboxError):
            run_query(connection, "SET enable_external_access = true")
        with pytest.raises(SandboxError):
            run_query(connection, "CREATE TABLE y (a INTEGER)")
    finally:
        connection.close()


def test_sandbox_caps_rows_and_reports_truncation(warehouse: Path) -> None:
    connection = open_sandbox(warehouse)
    try:
        result = run_query(connection, "SELECT n FROM v_tx", max_rows=1000)
        assert len(result.rows) == 1000
        assert result.truncated is True
        assert result.columns == ["n"]
    finally:
        connection.close()


def test_sandbox_stops_long_queries(warehouse: Path) -> None:
    connection = open_sandbox(warehouse)
    try:
        with pytest.raises(SandboxTimeout):
            run_query(
                connection,
                "SELECT count(*) FROM range(100000000) a, range(100000) b",
                timeout=0.5,
            )
    finally:
        connection.close()
