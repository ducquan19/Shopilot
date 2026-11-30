"""Readers for accepted upload formats."""

import zipfile
from pathlib import Path

from shopilot.importing.limits import (
    UNREADABLE_FILE_MESSAGE,
    ImportFileError,
    remaining_workspace_rows,
    validate_file,
    validate_workspace_rows,
)
from shopilot.importing.models import RawTable
from shopilot.importing.readers.csv import read_csv
from shopilot.importing.readers.excel import read_excel
from shopilot.importing.readers.sql import read_sql


def read_file(
    path: Path, *, current_workspace_rows: int = 0, source_file: str | None = None
) -> list[RawTable]:
    try:
        size_bytes = path.stat().st_size
    except OSError as error:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE) from error
    validate_file(path.name, size_bytes)
    if size_bytes == 0:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE)

    source_file = source_file or path.name
    extension = path.suffix.casefold()
    row_limit = remaining_workspace_rows(current_workspace_rows)
    try:
        if extension in {".xlsx", ".xls"}:
            tables = read_excel(path, source_file=source_file or path.name, row_limit=row_limit)
        elif extension == ".csv":
            tables = [read_csv(path, source_file=source_file or path.name, row_limit=row_limit)]
        else:
            tables = read_sql(path, source_file=source_file or path.name, row_limit=row_limit)
    except ImportFileError:
        raise
    except (OSError, UnicodeError, ValueError, zipfile.BadZipFile) as error:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE) from error

    if not tables:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE)
    validate_workspace_rows(current_workspace_rows, sum(len(table.rows) for table in tables))
    return tables
