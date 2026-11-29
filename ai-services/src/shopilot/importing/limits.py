"""Upload limits and import rejection errors."""

from pathlib import Path

MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024
MAX_FILES_PER_BATCH = 10
MAX_ROWS_PER_WORKSPACE = 500_000
ALLOWED_EXTENSIONS = frozenset({".xlsx", ".xls", ".csv", ".sql"})
UNREADABLE_FILE_MESSAGE = "Tệp trống hoặc không thể đọc được."


class ImportFileError(ValueError):
    """A user-facing reason that an uploaded file cannot be imported."""


def validate_file(filename: str, size_bytes: int) -> None:
    if Path(filename).suffix.casefold() not in ALLOWED_EXTENSIONS:
        raise ImportFileError(
            "Định dạng tệp không được hỗ trợ. Vui lòng tải lên .xlsx, .xls, .csv hoặc .sql."
        )
    if size_bytes > MAX_FILE_SIZE_BYTES:
        raise ImportFileError("Tệp vượt quá giới hạn 20 MB.")


def validate_batch_size(file_count: int) -> None:
    if file_count < 1:
        raise ImportFileError("Vui lòng chọn ít nhất một tệp.")
    if file_count > MAX_FILES_PER_BATCH:
        raise ImportFileError("Mỗi lần tải lên chỉ được tối đa 10 tệp.")


def remaining_workspace_rows(current_rows: int) -> int:
    if current_rows < 0:
        raise ValueError("Row counts must be non-negative.")
    if current_rows > MAX_ROWS_PER_WORKSPACE:
        raise ImportFileError("Tệp vượt quá giới hạn 500.000 dòng của workspace.")
    return MAX_ROWS_PER_WORKSPACE - current_rows


def validate_row_limit(incoming_rows: int, row_limit: int) -> None:
    if incoming_rows < 0 or row_limit < 0:
        raise ValueError("Row counts must be non-negative.")
    if incoming_rows > row_limit:
        raise ImportFileError("Tệp vượt quá giới hạn 500.000 dòng của workspace.")


def validate_workspace_rows(current_rows: int, incoming_rows: int) -> None:
    validate_row_limit(incoming_rows, remaining_workspace_rows(current_rows))
