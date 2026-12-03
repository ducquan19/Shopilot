"""In-process import event handlers."""

import logging
import shutil
from pathlib import Path
from uuid import UUID, uuid4

from shopilot.api.schemas import (
    ImportBatch,
    ImportStatus,
    Status1,
)
from shopilot.api.schemas import (
    StagedTable as ApiStagedTable,
)
from shopilot.catalog.refresh import refresh_workspace
from shopilot.db.connection import DuckDBConnection, connect
from shopilot.importing.commit import COMMIT_FAILURE_MESSAGE, ImportCommitError, commit_import
from shopilot.importing.limits import ImportFileError
from shopilot.importing.models import RawTable
from shopilot.importing.questions import (
    detect_table_questions,
    needs_table_purpose_question,
)
from shopilot.importing.readers import read_file
from shopilot.importing.roles import (
    ExistingOrderTable,
    StagedTable,
    classify_staged_table,
    column_set_fingerprint,
    stage_table,
)
from shopilot.importing.store import (
    ensure_import_schema,
    load_batch,
    load_committed_rows,
    load_existing_tables,
    load_mappings,
    load_order_tables,
    load_reserved_rows,
    load_source_paths,
    load_table_purpose,
    load_workspace_rules,
    replace_staged_tables,
    save_batch,
)
from shopilot.workspace.locks import workspace_lock
from shopilot.workspace.paths import workspace_root

logger = logging.getLogger(__name__)
ALL_FILES_REJECTED_MESSAGE = "Không có tệp hợp lệ để nhập. Vui lòng kiểm tra lỗi của từng tệp."
PROCESSING_FAILURE_MESSAGE = "Không thể xử lý tệp. Vui lòng kiểm tra định dạng và thử lại."


def _set_failed(
    connection: DuckDBConnection,
    batch: ImportBatch,
    paths: list[str],
    reason: str,
) -> None:
    batch.status = ImportStatus.failed
    batch.error = reason
    batch.report = None
    save_batch(connection, batch, paths, reserved_rows=0)


def _refresh_catalog(connection: DuckDBConnection, workspace_id: str, batch_id: str) -> None:
    """RefreshCatalog → SuggestProductGroups after ImportCompleted (SHP-009, SHP-015).

    The import is already committed; a failure here is logged and retried on the next refresh.
    """
    try:
        result = refresh_workspace(connection)
        batch = load_batch(connection, batch_id)
        if batch is not None and batch.report is not None:
            batch.report.product_group_suggestions = result.suggested_groups
            save_batch(connection, batch, load_source_paths(connection, batch_id), reserved_rows=0)
    except Exception as error:
        logger.error(
            "CatalogRefreshFailed",
            extra={
                "workspace_id": workspace_id,
                "batch_id": batch_id,
                "error_type": type(error).__name__,
            },
        )
        return
    logger.info(
        "CatalogRefreshed",
        extra={
            "workspace_id": workspace_id,
            "batch_id": batch_id,
            "sales_sets": len(result.model.sales_sets),
            "suggested_groups": result.suggested_groups,
        },
    )


def _cleanup_staging(batch_root: Path) -> None:
    if batch_root.exists():
        shutil.rmtree(batch_root)


def _process_batch(
    connection: DuckDBConnection,
    root: Path,
    batch_id: str,
) -> None:
    batch = load_batch(connection, batch_id)
    if batch is None or batch.status != ImportStatus.processing:
        return
    paths = load_source_paths(connection, batch_id)
    accepted_tables: list[tuple[RawTable, str]] = []
    accepted_rows = 0
    committed_rows = load_committed_rows(connection)
    reserved_rows = load_reserved_rows(connection, exclude_batch_id=batch_id)

    for index, item in enumerate(batch.files):
        if item.status.value != "accepted":
            continue
        source_path = paths[index] if index < len(paths) else ""
        if not source_path:
            item.status = Status1.rejected
            item.error = PROCESSING_FAILURE_MESSAGE
            continue
        try:
            raw_tables = read_file(
                Path(source_path),
                current_workspace_rows=committed_rows + reserved_rows + accepted_rows,
                source_file=item.file_name,
            )
        except ImportFileError as error:
            item.status = Status1.rejected
            item.error = str(error)
            continue
        item.status = Status1.accepted
        item.error = None
        accepted_tables.extend((raw_table, item.source_name) for raw_table in raw_tables)
        accepted_rows += sum(len(raw_table.rows) for raw_table in raw_tables)

    if not accepted_tables:
        _set_failed(connection, batch, paths, ALL_FILES_REJECTED_MESSAGE)
        _cleanup_staging(root / "staged" / batch_id)
        logger.info(
            "ImportFailed",
            extra={"workspace_id": root.name, "batch_id": batch_id, "reason": batch.error},
        )
        return

    try:
        mappings = load_mappings(connection)
        existing_tables = load_existing_tables(connection)
        existing_orders = load_order_tables(connection)
        staged_raw: list[tuple[StagedTable, RawTable]] = []
        for raw_table, source_name in accepted_tables:
            # The Excel reader names a single-sheet workbook after its file, so
            # raw_table.name differs from sheet_name only in that case.
            table_label = raw_table.name if raw_table.sheet_name is not None else None
            proposed_name = f"{source_name} - {table_label}" if table_label else source_name
            raw_table.name = proposed_name
            staged_table = stage_table(
                raw_table,
                staged_table_id=str(uuid4()),
                existing_mappings=mappings,
                existing_tables=existing_tables,
                order_tables=existing_orders,
            )
            staged_raw.append((staged_table, raw_table))

        staged_with_context: list[tuple[StagedTable, RawTable]] = []
        purpose_required_by_id: dict[str, bool] = {}
        for staged_value, raw_value in staged_raw:
            staged = staged_value
            raw = raw_value
            matching_orders = [
                order for order in existing_orders if order.table_id != staged.append_to_table_id
            ]
            for other_staged, other_raw in staged_raw:
                if other_staged.staged_table_id == staged.staged_table_id:
                    continue
                other_record_index = next(
                    (
                        index
                        for index, column in enumerate(other_staged.columns)
                        if column.detected_role == "record_id"
                    ),
                    None,
                )
                if other_record_index is not None and not any(
                    column.detected_role == "product" for column in other_staged.columns
                ):
                    matching_orders.append(
                        ExistingOrderTable(
                            record_ids=[
                                row[other_record_index]
                                for row in other_raw.rows
                                if other_record_index < len(row)
                                and row[other_record_index] is not None
                            ]
                        )
                    )

            fingerprint = column_set_fingerprint([column.original_name for column in raw.columns])
            purpose = load_table_purpose(connection, fingerprint)
            purpose_required = needs_table_purpose_question(raw, staged, matching_orders)
            purpose_required_by_id[staged.staged_table_id] = purpose_required
            classified = classify_staged_table(
                raw,
                staged,
                table_purpose_required=purpose_required,
                table_purpose=purpose,
                order_tables=matching_orders,
            )
            staged_with_context.append((classified, raw))

        questions = detect_table_questions(
            staged_with_context,
            purpose_required_by_id,
            load_workspace_rules(connection),
        )

        batch.tables = [
            ApiStagedTable.model_validate(staged.model_dump(mode="json", by_alias=True))
            for staged, _ in staged_with_context
        ]
        batch.questions = questions
        requires_confirmation = bool(questions) or any(
            staged.requires_confirmation for staged, _ in staged_with_context
        )
        batch.status = (
            ImportStatus.needs_confirmation if requires_confirmation else ImportStatus.committing
        )
        connection.execute("BEGIN TRANSACTION")
        try:
            replace_staged_tables(connection, batch_id, staged_with_context)
            save_batch(
                connection,
                batch,
                paths,
                reserved_rows=accepted_rows,
            )
            connection.execute("COMMIT")
        except Exception:
            connection.execute("ROLLBACK")
            raise
    except Exception as error:
        logger.error(
            "Import parsing failed",
            extra={"batch_id": batch_id, "error_type": type(error).__name__},
        )
        _set_failed(connection, batch, paths, PROCESSING_FAILURE_MESSAGE)
        _cleanup_staging(root / "staged" / batch_id)
        logger.info(
            "ImportFailed",
            extra={"workspace_id": root.name, "batch_id": batch_id, "reason": batch.error},
        )
        return

    logger.info(
        "ImportParsed",
        extra={
            "workspace_id": root.name,
            "batch_id": batch_id,
            "requires_confirmation": requires_confirmation,
        },
    )
    if batch.status == ImportStatus.committing:
        try:
            completed = commit_import(connection, batch_id)
            if completed.status == ImportStatus.completed:
                logger.info(
                    "ImportCompleted",
                    extra={
                        "workspace_id": root.name,
                        "batch_id": batch_id,
                        "table_ids": [
                            table.table_id
                            for table in (completed.report.tables if completed.report else [])
                        ],
                    },
                )
                _refresh_catalog(connection, root.name, batch_id)
            else:
                logger.info(
                    "ImportFailed",
                    extra={
                        "workspace_id": root.name,
                        "batch_id": batch_id,
                        "reason": completed.error,
                    },
                )
        except ImportCommitError:
            logger.info(
                "ImportFailed",
                extra={
                    "workspace_id": root.name,
                    "batch_id": batch_id,
                    "reason": COMMIT_FAILURE_MESSAGE,
                },
            )
        _cleanup_staging(root / "staged" / batch_id)


async def parse_import(data_root: Path, workspace_id: UUID, batch_id: str) -> None:
    """Run queued ImportReceived events in request order under the workspace lock."""
    workspace_id_text = str(workspace_id)
    root = workspace_root(workspace_id, data_root)
    async with workspace_lock(workspace_id_text):
        connection = connect(root / "warehouse.duckdb")
        try:
            ensure_import_schema(connection)
            pending_ids = connection.execute(
                """
                SELECT batch_id FROM meta.import_batches
                WHERE status = ? ORDER BY created_at, batch_id
                """,
                [ImportStatus.processing.value],
            ).fetchall()
            pending_batch_ids = [str(row[0]) for row in pending_ids]
            if batch_id not in pending_batch_ids:
                return
            for pending_batch_id in pending_batch_ids:
                try:
                    _process_batch(connection, root, pending_batch_id)
                except Exception as error:
                    logger.error(
                        "Import handler failed",
                        extra={
                            "workspace_id": workspace_id_text,
                            "batch_id": pending_batch_id,
                            "error_type": type(error).__name__,
                        },
                    )
                    batch = load_batch(connection, pending_batch_id)
                    if batch is not None and batch.status == ImportStatus.processing:
                        paths = load_source_paths(connection, pending_batch_id)
                        _set_failed(connection, batch, paths, PROCESSING_FAILURE_MESSAGE)
                        _cleanup_staging(root / "staged" / pending_batch_id)
                        logger.info(
                            "ImportFailed",
                            extra={
                                "workspace_id": workspace_id_text,
                                "batch_id": pending_batch_id,
                                "reason": batch.error,
                            },
                        )
        finally:
            connection.close()


async def commit_confirmed_import(data_root: Path, workspace_id: UUID, batch_id: str) -> None:
    workspace_id_text = str(workspace_id)
    root = workspace_root(workspace_id, data_root)
    async with workspace_lock(workspace_id_text):
        connection = connect(root / "warehouse.duckdb")
        try:
            ensure_import_schema(connection)
            batch = load_batch(connection, batch_id)
            if batch is None or batch.status != ImportStatus.committing:
                return
            try:
                completed = commit_import(connection, batch_id)
            except ImportCommitError:
                logger.info(
                    "ImportFailed",
                    extra={
                        "workspace_id": workspace_id_text,
                        "batch_id": batch_id,
                        "reason": COMMIT_FAILURE_MESSAGE,
                    },
                )
            else:
                if completed.status == ImportStatus.completed:
                    logger.info(
                        "ImportCompleted",
                        extra={
                            "workspace_id": workspace_id_text,
                            "batch_id": batch_id,
                            "table_ids": [
                                table.table_id
                                for table in (completed.report.tables if completed.report else [])
                            ],
                        },
                    )
                    _refresh_catalog(connection, workspace_id_text, batch_id)
        finally:
            connection.close()
        _cleanup_staging(root / "staged" / batch_id)
