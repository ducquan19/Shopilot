"""Excel reader for .xlsx and legacy .xls workbooks."""

import math
from pathlib import Path

import pandas as pd
from python_calamine import CalamineError, CalamineWorkbook

from shopilot.importing.limits import (
    MAX_ROWS_PER_WORKSPACE,
    UNREADABLE_FILE_MESSAGE,
    ImportFileError,
    validate_row_limit,
)
from shopilot.importing.models import RawTable
from shopilot.importing.normalize import normalize_table


def _value_or_none(value: object) -> object:
    if value is None:
        return None
    if isinstance(value, float) and math.isnan(value):
        return None
    return value


def _validate_workbook_row_limit(path: Path, row_limit: int) -> None:
    workbook = CalamineWorkbook.from_path(  # pyright: ignore[reportUnknownMemberType]
        str(path)
    )
    try:
        incoming_rows = 0
        for sheet_name in workbook.sheet_names:
            sheet = workbook.get_sheet_by_name(sheet_name)
            has_header = False
            for row in sheet.iter_rows():
                if not any(_value_or_none(value) is not None for value in row):
                    continue
                if not has_header:
                    has_header = True
                    continue
                incoming_rows += 1
                validate_row_limit(incoming_rows, row_limit)
    finally:
        workbook.close()


def read_excel(
    path: Path,
    *,
    source_file: str | None = None,
    row_limit: int = MAX_ROWS_PER_WORKSPACE,
) -> list[RawTable]:
    try:
        _validate_workbook_row_limit(path, row_limit)
        sheets: dict[str, pd.DataFrame] = pd.read_excel(  # type: ignore[reportUnknownMemberType]
            path, sheet_name=None, header=None, dtype=object, engine="calamine"
        )
        tables: list[RawTable] = []
        for sheet_name, sheet in sheets.items():
            raw_rows = [
                [_value_or_none(value) for value in row]
                for row in sheet.itertuples(index=False, name=None)
            ]
            raw_rows = [row for row in raw_rows if any(value is not None for value in row)]
            if not raw_rows or not any(value is not None for value in raw_rows[0]):
                continue
            headers = raw_rows[0]
            tables.append(
                normalize_table(
                    name=sheet_name,
                    source_file=source_file or path.name,
                    sheet_name=sheet_name,
                    headers=headers,
                    rows=raw_rows[1:],
                )
            )
    except ImportFileError:
        raise
    except (CalamineError, OSError, ImportError, KeyError, ValueError) as error:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE) from error
    if not tables:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE)
    return tables
