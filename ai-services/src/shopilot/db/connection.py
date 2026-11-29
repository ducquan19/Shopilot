from pathlib import Path

import duckdb

DuckDBConnection = duckdb.DuckDBPyConnection
DuckDBError = duckdb.Error


def connect(database_path: Path, *, read_only: bool = False) -> duckdb.DuckDBPyConnection:
    """Open a DuckDB workspace database. This is the only module that opens connections."""
    return duckdb.connect(str(database_path), read_only=read_only)
