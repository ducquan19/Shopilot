from pathlib import Path
from uuid import UUID

from shopilot.config import get_settings


def workspace_root(workspace_id: UUID, data_root: Path | None = None) -> Path:
    root = data_root if data_root is not None else Path(get_settings().data_root)
    return root / "workspaces" / str(workspace_id)


def workspace_database_path(workspace_id: UUID, data_root: Path | None = None) -> Path:
    return workspace_root(workspace_id, data_root) / "warehouse.duckdb"
