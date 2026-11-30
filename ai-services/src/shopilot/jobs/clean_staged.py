"""Expire pending import confirmations and their staged uploads."""

import logging
import shutil
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from shopilot.api.schemas import ImportStatus
from shopilot.db.connection import connect
from shopilot.importing.store import (
    ensure_import_schema,
    load_batch,
    load_source_paths,
    save_batch,
)
from shopilot.workspace.locks import workspace_lock

logger = logging.getLogger(__name__)
EXPIRED_CONFIRMATION_MESSAGE = "Đã hết hạn xác nhận"
VN_ZONE = ZoneInfo("Asia/Ho_Chi_Minh")
CONFIRMATION_TTL = timedelta(hours=24)


async def clean_staged_files(data_root: Path, *, now: datetime | None = None) -> int:
    current_time = now or datetime.now(VN_ZONE)
    workspaces_root = data_root / "workspaces"
    if not workspaces_root.is_dir():
        return 0
    expired_count = 0
    for workspace_dir in workspaces_root.iterdir():
        if not workspace_dir.is_dir():
            continue
        database_path = workspace_dir / "warehouse.duckdb"
        if not database_path.is_file():
            continue
        async with workspace_lock(workspace_dir.name):
            connection = connect(database_path)
            try:
                ensure_import_schema(connection)
                candidates = connection.execute(
                    """
                    SELECT batch_id FROM meta.import_batches
                    WHERE status = ?
                    """,
                    [ImportStatus.needs_confirmation.value],
                ).fetchall()
                for (batch_id_value,) in candidates:
                    batch_id = str(batch_id_value)
                    batch = load_batch(connection, batch_id)
                    if batch is None or batch.status != ImportStatus.needs_confirmation:
                        continue
                    if current_time - batch.created_at <= CONFIRMATION_TTL:
                        continue
                    paths = load_source_paths(connection, batch_id)
                    batch.status = ImportStatus.failed
                    batch.error = EXPIRED_CONFIRMATION_MESSAGE
                    batch.report = None
                    save_batch(connection, batch, paths, reserved_rows=0)
                    staging_dir = workspace_dir / "staged" / batch_id
                    if staging_dir.exists():
                        shutil.rmtree(staging_dir)
                    expired_count += 1
                    logger.info(
                        "ImportFailed",
                        extra={
                            "workspace_id": workspace_dir.name,
                            "batch_id": batch_id,
                            "reason": EXPIRED_CONFIRMATION_MESSAGE,
                        },
                    )
            finally:
                connection.close()
    return expired_count
