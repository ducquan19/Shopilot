"""Excel reader for .xlsx and legacy .xls workbooks."""

import math
from pathlib import Path

import pandas as pd
from python_calamine import CalamineError, CalamineWorkbook

from shopilot.importing.header import HEADER_SEARCH_ROWS, find_header_index, is_empty_row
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
            leading_rows: list[list[object]] = []
            header_found = False
            for row in sheet.iter_rows():
                values = [_value_or_none(value) for value in row]
                if is_empty_row(values):
                    continue
                if not header_found:
                    leading_rows.append(values)
                    if len(leading_rows) < HEADER_SEARCH_ROWS:
                        continue
                    header_found = True
                    incoming_rows += len(leading_rows) - 1 - find_header_index(leading_rows)
                    validate_row_limit(incoming_rows, row_limit)
                    continue
                incoming_rows += 1
                validate_row_limit(incoming_rows, row_limit)
            if not header_found and leading_rows:
                incoming_rows += len(leading_rows) - 1 - find_header_index(leading_rows)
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
        # One sheet: the table is named after the file ("DanhSachHoaDon"), not "Sheet1".
        single_sheet = len(sheets) == 1
        for sheet_name, sheet in sheets.items():
            raw_rows = [
                [_value_or_none(value) for value in row]
                for row in sheet.itertuples(index=False, name=None)
            ]
            raw_rows = [row for row in raw_rows if not is_empty_row(row)]
            if not raw_rows:
                continue
            header_index = find_header_index(raw_rows)
            headers = raw_rows[header_index]
            tables.append(
                normalize_table(
                    name=Path(source_file or path.name).stem if single_sheet else sheet_name,
                    source_file=source_file or path.name,
                    sheet_name=sheet_name,
                    headers=headers,
                    rows=raw_rows[header_index + 1 :],
                )
            )
    except ImportFileError:
        raise
    except (CalamineError, OSError, ImportError, KeyError, ValueError) as error:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE) from error
    if not tables:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE)
    return tables
