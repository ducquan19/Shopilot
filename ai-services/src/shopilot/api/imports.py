"""Internal endpoints for the import confirmation and commit flow."""

import logging
from collections.abc import Callable, Sequence
from datetime import datetime
from pathlib import Path
from typing import Annotated
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, Request
from fastapi import Path as ApiPath
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from starlette.datastructures import FormData, UploadFile

from shopilot.api.schemas import (
    ConfirmImportRequest,
    ImportBatch,
    ImportFile,
    ImportStatus,
    Status1,
)
from shopilot.api.schemas import (
    StagedTable as ApiStagedTable,
)
from shopilot.db.connection import DuckDBConnection, connect
from shopilot.events.handlers import commit_confirmed_import, parse_import
from shopilot.importing.limits import (
    MAX_FILE_SIZE_BYTES,
    MAX_ROWS_PER_WORKSPACE,
    ImportFileError,
    validate_batch_size,
    validate_file,
)
from shopilot.importing.models import RawTable
from shopilot.importing.questions import (
    detect_table_questions,
    needs_table_purpose_question,
    rule_key_for_question,
)
from shopilot.importing.roles import (
    ExistingOrderTable,
    SemanticRole,
    StagedTable,
    classify_staged_table,
    column_set_fingerprint,
)
from shopilot.importing.store import (
    ensure_import_schema,
    load_batch,
    load_committed_rows,
    load_order_tables,
    load_reserved_rows,
    load_source_paths,
    load_staged_tables,
    load_table_purpose,
    load_workspace_rules,
    replace_staged_tables,
    save_batch,
    save_confirmed_mapping,
    save_workspace_rule,
)
from shopilot.workspace.locks import workspace_lock
from shopilot.workspace.paths import workspace_database_path, workspace_root

logger = logging.getLogger(__name__)
VN_ZONE = ZoneInfo("Asia/Ho_Chi_Minh")
MAX_SOURCE_NAME_LENGTH = 100


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"code": code, "message": message})


def _safe_file_name(value: str | None) -> str:
    name = "" if value is None else value.replace("\\", "/").split("/")[-1]
    return name or "upload.bin"


def _source_name(value: str | None, file_name: str) -> str:
    cleaned = "" if value is None else value.strip()
    return cleaned or Path(file_name).stem


def _import_file(
    file_name: str,
    source_name: str,
    size_bytes: int,
    status: Status1,
    error: str | None,
) -> ImportFile:
    return ImportFile.model_validate(
        {
            "fileName": file_name,
            "sourceName": source_name,
            "sizeBytes": size_bytes,
            "status": status.value,
            "error": error,
        }
    )


def _files(form: FormData) -> Sequence[UploadFile | str]:
    return form.getlist("files")


def _source_names(form: FormData, count: int) -> list[str] | None:
    values = form.getlist("sourceNames")
    if not values:
        return []
    if len(values) != count or any(not isinstance(value, str) for value in values):
        return None
    names = [str(value) for value in values]
    if any(len(name) > MAX_SOURCE_NAME_LENGTH for name in names):
        return None
    return names


async def _write_upload(upload: UploadFile, destination: Path) -> int:
    size = 0
    with destination.open("wb") as target:
        while chunk := await upload.read(64 * 1024):
            size += len(chunk)
            if size > MAX_FILE_SIZE_BYTES:
                target.close()
                destination.unlink(missing_ok=True)
                return size
            target.write(chunk)
    return size


def _validate_confirm(
    batch: ImportBatch,
    request: ConfirmImportRequest,
    staged_tables: list[tuple[StagedTable, RawTable]],
) -> tuple[str, str] | None:
    staged_by_id = {staged.staged_table_id: staged for staged, _raw in staged_tables}
    required = {
        staged.staged_table_id for staged, _raw in staged_tables if staged.requires_confirmation
    }
    submitted_ids = [table.staged_table_id for table in request.tables]
    if len(set(submitted_ids)) != len(submitted_ids):
        return "VALIDATION_ERROR", "Thông tin xác nhận bảng không hợp lệ."
    if any(table_id not in staged_by_id for table_id in submitted_ids):
        return "VALIDATION_ERROR", "Không tìm thấy bảng cần xác nhận trong lô nhập."
    if not required.issubset(set(submitted_ids)):
        return "MISSING_CONFIRMATION", "Vui lòng xác nhận tất cả các bảng được yêu cầu."

    for submitted in request.tables:
        staged = staged_by_id[submitted.staged_table_id]
        valid_columns = {column.name for column in staged.columns}
        seen_columns: set[str] = set()
        final_roles = {column.name: column.detected_role for column in staged.columns}
        for column in submitted.columns:
            if column.name not in valid_columns or column.name in seen_columns:
                return "VALIDATION_ERROR", "Tên cột xác nhận không hợp lệ."
            seen_columns.add(column.name)
            final_roles[column.name] = None if column.role is None else column.role.value
        assigned_roles = [role for role in final_roles.values() if role is not None]
        if len(assigned_roles) != len(set(assigned_roles)):
            return "DUPLICATE_ROLE", "Mỗi vai trò chỉ được gán cho một cột trong cùng bảng."

    questions = {question.id: question for question in batch.questions}
    answer_ids = [answer.question_id for answer in request.answers or []]
    if len(answer_ids) != len(set(answer_ids)) or any(
        answer_id not in questions for answer_id in answer_ids
    ):
        return "INVALID_ANSWER", "Câu trả lời dữ liệu không hợp lệ."
    if set(answer_ids) != set(questions):
        return "MISSING_ANSWER", "Vui lòng trả lời tất cả câu hỏi về dữ liệu."
    for answer in request.answers or []:
        question = questions[answer.question_id]
        if answer.option not in {option.value for option in question.options}:
            return "INVALID_ANSWER", "Lựa chọn cho câu hỏi dữ liệu không hợp lệ."
    return None


def _reclassify(
    connection: DuckDBConnection,
    staged_tables: list[tuple[StagedTable, RawTable]],
) -> tuple[list[tuple[StagedTable, RawTable]], dict[str, bool]]:
    existing_orders = load_order_tables(connection)
    updated: list[tuple[StagedTable, RawTable]] = []
    purpose_required_by_id: dict[str, bool] = {}
    for staged, raw in staged_tables:
        matching_orders = [
            order for order in existing_orders if order.table_id != staged.append_to_table_id
        ]
        for other_staged, other_raw in staged_tables:
            if other_staged.staged_table_id == staged.staged_table_id:
                continue
            record_index = next(
                (
                    index
                    for index, column in enumerate(other_staged.columns)
                    if column.detected_role == "record_id"
                ),
                None,
            )
            if record_index is not None and not any(
                column.detected_role == "product" for column in other_staged.columns
            ):
                matching_orders.append(
                    ExistingOrderTable(
                        record_ids=[
                            row[record_index]
                            for row in other_raw.rows
                            if record_index < len(row) and row[record_index] is not None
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
        updated.append((classified, raw))
    return updated, purpose_required_by_id


def create_import_router(
    *,
    internal_auth: Callable[[], None],
    data_root: Path | None,
) -> APIRouter:
    router = APIRouter(dependencies=[Depends(internal_auth)])

    @router.post(
        "/internal/v1/workspaces/{workspaceId}/imports",
        status_code=202,
        response_model=ImportBatch,
        responses={
            400: {"description": "Invalid upload."},
            413: {"description": "Workspace row limit."},
        },
    )
    async def upload_import(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        request: Request,
        background_tasks: BackgroundTasks,
    ) -> ImportBatch | JSONResponse:
        try:
            form = await request.form()
        except (ValueError, RuntimeError):
            return _error(400, "VALIDATION_ERROR", "Dữ liệu tải lên không hợp lệ.")
        files = _files(form)
        try:
            validate_batch_size(len(files))
        except ImportFileError as error:
            code = "NO_FILES" if len(files) == 0 else "TOO_MANY_FILES"
            return _error(400, code, str(error))
        source_names = _source_names(form, len(files))
        if source_names is None:
            return _error(400, "VALIDATION_ERROR", "Tên nguồn dữ liệu không hợp lệ.")
        if any(not isinstance(value, UploadFile) for value in files):
            return _error(400, "VALIDATION_ERROR", "Danh sách tệp tải lên không hợp lệ.")

        root = workspace_root(workspace_id, data_root)
        database_path = workspace_database_path(workspace_id, data_root)
        if not database_path.is_file():
            return _error(404, "NOT_FOUND", "Không tìm thấy workspace.")

        async with workspace_lock(str(workspace_id)):
            connection = connect(database_path)
            try:
                ensure_import_schema(connection)
                committed_rows = load_committed_rows(connection)
                reserved_rows = load_reserved_rows(connection)
                if committed_rows + reserved_rows >= MAX_ROWS_PER_WORKSPACE:
                    return _error(
                        413,
                        "WORKSPACE_ROW_LIMIT",
                        "Workspace đã đạt giới hạn 500.000 dòng.",
                    )
                batch_id = str(uuid4())
                stage_root = root / "staged" / batch_id
                stage_root.mkdir(parents=True, exist_ok=True)
                import_files: list[ImportFile] = []
                source_paths: list[str] = []
                for index, value in enumerate(files):
                    if not isinstance(value, UploadFile):
                        continue
                    file_name = _safe_file_name(value.filename)
                    source_name = _source_name(
                        source_names[index] if index < len(source_names) else None,
                        file_name,
                    )
                    try:
                        validate_file(file_name, 0)
                    except ImportFileError as error:
                        import_files.append(
                            _import_file(file_name, source_name, 0, Status1.rejected, str(error))
                        )
                        source_paths.append("")
                        await value.close()
                        continue
                    suffix = Path(file_name).suffix.casefold()
                    disk_path = stage_root / f"{index:02d}-{uuid4().hex}{suffix}"
                    size_bytes = await _write_upload(value, disk_path)
                    await value.close()
                    if size_bytes > MAX_FILE_SIZE_BYTES:
                        import_files.append(
                            _import_file(
                                file_name,
                                source_name,
                                size_bytes,
                                Status1.rejected,
                                "Tệp vượt quá giới hạn 20 MB.",
                            )
                        )
                        source_paths.append("")
                        continue
                    import_files.append(
                        _import_file(file_name, source_name, size_bytes, Status1.accepted, None)
                    )
                    source_paths.append(str(disk_path))

                batch = ImportBatch.model_validate(
                    {
                        "id": batch_id,
                        "status": ImportStatus.processing.value,
                        "createdAt": datetime.now(VN_ZONE).isoformat(),
                        "fileNames": [item.file_name for item in import_files],
                        "files": [
                            item.model_dump(mode="json", by_alias=True) for item in import_files
                        ],
                        "tables": [],
                        "questions": [],
                        "report": None,
                        "error": None,
                    }
                )
                save_batch(connection, batch, source_paths)
            finally:
                connection.close()

        logger.info(
            "ImportReceived",
            extra={"workspace_id": str(workspace_id), "batch_id": batch_id},
        )
        background_tasks.add_task(
            parse_import, data_root or root.parents[1], workspace_id, batch_id
        )
        return batch

    @router.get(
        "/internal/v1/workspaces/{workspaceId}/imports/{batchId}",
        response_model=ImportBatch,
        responses={404: {"description": "Batch not found."}},
    )
    async def get_import(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        batch_id: Annotated[str, ApiPath(alias="batchId")],
    ) -> ImportBatch | JSONResponse:
        async with workspace_lock(str(workspace_id)):
            database_path = workspace_database_path(workspace_id, data_root)
            if not database_path.is_file():
                return _error(404, "NOT_FOUND", "Không tìm thấy lô nhập.")
            connection = connect(database_path)
            try:
                ensure_import_schema(connection)
                batch = load_batch(connection, batch_id)
            finally:
                connection.close()
        if batch is None:
            return _error(404, "NOT_FOUND", "Không tìm thấy lô nhập.")
        return batch

    @router.post(
        "/internal/v1/workspaces/{workspaceId}/imports/{batchId}/confirm",
        status_code=202,
        response_model=ImportBatch,
        responses={
            400: {"description": "Invalid confirmation."},
            409: {"description": "Batch is not awaiting confirmation."},
        },
    )
    async def confirm_import(
        workspace_id: Annotated[UUID, ApiPath(alias="workspaceId")],
        batch_id: Annotated[str, ApiPath(alias="batchId")],
        request: Request,
        background_tasks: BackgroundTasks,
    ) -> ImportBatch | JSONResponse:
        try:
            payload = await request.json()
            confirmation = ConfirmImportRequest.model_validate(payload)
        except (ValueError, ValidationError):
            return _error(400, "VALIDATION_ERROR", "Thông tin xác nhận không hợp lệ.")

        should_commit = False
        async with workspace_lock(str(workspace_id)):
            database_path = workspace_database_path(workspace_id, data_root)
            if not database_path.is_file():
                return _error(404, "NOT_FOUND", "Không tìm thấy lô nhập.")
            connection = connect(database_path)
            try:
                ensure_import_schema(connection)
                batch = load_batch(connection, batch_id)
                if batch is None:
                    return _error(404, "NOT_FOUND", "Không tìm thấy lô nhập.")
                if batch.status != ImportStatus.needs_confirmation:
                    return _error(
                        409,
                        "INVALID_BATCH_STATUS",
                        "Lô nhập hiện không ở trạng thái chờ xác nhận.",
                    )
                staged_tables = load_staged_tables(connection, batch_id)
                validation_error = _validate_confirm(batch, confirmation, staged_tables)
                if validation_error is not None:
                    code, message = validation_error
                    return _error(400, code, message)

                connection.execute("BEGIN TRANSACTION")
                try:
                    staged_by_id = {staged.staged_table_id: staged for staged, _ in staged_tables}
                    for submitted in confirmation.tables:
                        staged = staged_by_id[submitted.staged_table_id]
                        columns = {column.name: column for column in staged.columns}
                        mapping: dict[str, SemanticRole | None] = {
                            column.name: column.detected_role for column in staged.columns
                        }
                        for submitted_column in submitted.columns:
                            role = (
                                None
                                if submitted_column.role is None
                                else submitted_column.role.value
                            )
                            mapping[submitted_column.name] = role
                            columns[submitted_column.name] = columns[
                                submitted_column.name
                            ].model_copy(
                                update={
                                    "detected_role": role,
                                    "confidence": 1.0,
                                    "candidate_for": [],
                                }
                            )
                        staged_by_id[submitted.staged_table_id] = staged.model_copy(
                            update={"columns": list(columns.values())}
                        )
                        save_confirmed_mapping(
                            connection,
                            column_set_fingerprint([column.name for column in staged.columns]),
                            mapping,
                        )

                    question_by_id = {question.id: question for question in batch.questions}
                    files_by_name = {item.file_name: item for item in batch.files}
                    for answer in confirmation.answers or []:
                        question = question_by_id[answer.question_id]
                        rule_type, rule_key = rule_key_for_question(question, staged_tables)
                        staged = staged_by_id[question.staged_table_ids[0]]
                        file_entry = files_by_name.get(staged.file_name)
                        save_workspace_rule(
                            connection,
                            rule_type,
                            rule_key,
                            answer.option,
                            batch_id,
                            staged.file_name if file_entry is None else file_entry.file_name,
                        )

                    updated_staged_tables = [
                        (staged_by_id[staged.staged_table_id], raw) for staged, raw in staged_tables
                    ]
                    classified_tables, purpose_required_by_id = _reclassify(
                        connection, updated_staged_tables
                    )
                    new_questions = detect_table_questions(
                        classified_tables,
                        purpose_required_by_id,
                        load_workspace_rules(connection),
                    )
                    batch.tables = [
                        ApiStagedTable.model_validate(staged.model_dump(mode="json", by_alias=True))
                        for staged, _ in classified_tables
                    ]
                    batch.questions = new_questions
                    requires_confirmation = bool(new_questions) or any(
                        staged.requires_confirmation for staged, _ in classified_tables
                    )
                    batch.status = (
                        ImportStatus.needs_confirmation
                        if requires_confirmation
                        else ImportStatus.committing
                    )
                    paths = load_source_paths(connection, batch_id)
                    replace_staged_tables(connection, batch_id, classified_tables)
                    reserved_rows = connection.execute(
                        "SELECT reserved_rows FROM meta.import_batches WHERE batch_id = ?",
                        [batch_id],
                    ).fetchone()
                    save_batch(
                        connection,
                        batch,
                        paths,
                        reserved_rows=0 if reserved_rows is None else int(reserved_rows[0]),
                    )
                    connection.execute("COMMIT")
                    should_commit = batch.status == ImportStatus.committing
                except Exception:
                    connection.execute("ROLLBACK")
                    raise
            finally:
                connection.close()

        if should_commit:
            logger.info(
                "ImportConfirmed",
                extra={"workspace_id": str(workspace_id), "batch_id": batch_id},
            )
            background_tasks.add_task(
                commit_confirmed_import,
                data_root or workspace_root(workspace_id).parents[1],
                workspace_id,
                batch_id,
            )
        return batch

    return router
