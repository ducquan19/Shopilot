"""The pre-built sample workspace (F02 "Dùng thử ngay", "Dùng dữ liệu mẫu").

`scripts/build_sample_workspace.py` imports `data/sample` through the import pipeline once and
writes `{data_root}/sample/warehouse.duckdb`. Cloning copies that file into a new workspace, so a
demo workspace is ready in well under 5 seconds and holds the same catalog, rules and views as an
imported one.
"""

from __future__ import annotations

import os
import shutil
from pathlib import Path
from typing import Literal

from shopilot.db.connection import connect
from shopilot.products.groups import ALIASES_TABLE

CloneResult = Literal["cloned", "not_empty", "missing"]


def sample_workspace_path(data_root: Path) -> Path:
    return data_root / "sample" / "warehouse.duckdb"


def has_user_tables(warehouse: Path) -> bool:
    """True when the workspace holds imported data (user tables, not the product alias table)."""
    if not warehouse.exists():
        return False
    connection = connect(warehouse, read_only=True)
    try:
        row = connection.execute(
            "SELECT count(*) FROM information_schema.tables "
            "WHERE table_schema = 'main' AND table_type = 'BASE TABLE' "
            f"AND table_name <> '{ALIASES_TABLE}'"
        ).fetchone()
    finally:
        connection.close()
    return row is not None and int(row[0]) > 0


def clone_sample(data_root: Path, warehouse: Path) -> CloneResult:
    """Copy the sample workspace into `warehouse`; the caller holds the workspace lock."""
    source = sample_workspace_path(data_root)
    if not source.exists():
        return "missing"
    if has_user_tables(warehouse):
        return "not_empty"
    warehouse.parent.mkdir(parents=True, exist_ok=True)
    partial = warehouse.with_name(warehouse.name + ".cloning")
    shutil.copyfile(source, partial)
    os.replace(partial, warehouse)
    wal = warehouse.with_name(warehouse.name + ".wal")
    if wal.exists():
        wal.unlink()
    return "cloned"
