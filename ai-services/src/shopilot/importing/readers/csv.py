"""CSV reader with the encodings and delimiters supported by domains §4."""

import csv as csv_module
import io
from collections.abc import Iterable, Sequence
from pathlib import Path

from charset_normalizer import from_bytes

from shopilot.importing.header import HEADER_SEARCH_ROWS, find_header_index, is_header_candidate
from shopilot.importing.limits import (
    MAX_ROWS_PER_WORKSPACE,
    UNREADABLE_FILE_MESSAGE,
    ImportFileError,
    validate_row_limit,
)
from shopilot.importing.models import RawTable
from shopilot.importing.normalize import normalize_table


def _detect_encoding(data: bytes) -> str:
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return "utf-16"
    sample = data[:4096]
    if sample:
        even_nulls = sample[::2].count(0) / len(sample[::2])
        odd_nulls = sample[1::2].count(0) / max(1, len(sample[1::2]))
        if odd_nulls > 0.2 and even_nulls < 0.05:
            return "utf-16-le"
        if even_nulls > 0.2 and odd_nulls < 0.05:
            return "utf-16-be"
    try:
        data.decode("utf-8-sig")
        return "utf-8-sig"
    except UnicodeDecodeError:
        best_match = from_bytes(data).best()
        detected = "" if best_match is None else best_match.encoding.casefold().replace("_", "-")
        if detected in {"utf-16", "utf-16-le", "utf-16-be"}:
            return "utf-16"
        if detected in {"utf-8", "utf-8-sig"}:
            return "utf-8-sig"
        if detected in {"cp1258", "windows-1258", "windows1258"}:
            return "windows-1258"
        return "windows-1258"


def _detect_delimiter(sample: str) -> str:
    try:
        dialect = csv_module.Sniffer().sniff(sample, delimiters=",;\t")
        return dialect.delimiter
    except csv_module.Error:
        counts = {delimiter: sample.count(delimiter) for delimiter in (",", ";", "\t")}
        return max(counts, key=counts.__getitem__)


def _clean_rows(
    rows: Iterable[Sequence[str]], row_limit: int
) -> tuple[list[object], list[list[object]]]:
    iterator = (list[object](row) for row in rows if any(cell.strip() for cell in row))
    leading: list[list[object]] = []
    for row in iterator:
        leading.append(row)
        if len(leading) >= HEADER_SEARCH_ROWS or is_header_candidate(row):
            break
        # Until a header is found, count as if the first row were the header, so an over-limit
        # file stops at the first excess row (differs only when < 10 rows of capacity remain).
        validate_row_limit(len(leading) - 1, row_limit)
    if not leading:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE)
    header_index = find_header_index(leading)
    headers = leading[header_index]
    data_rows: list[list[object]] = []

    def add(row: list[object]) -> None:
        validate_row_limit(len(data_rows) + 1, row_limit)
        if len(row) > len(headers):
            headers.extend(f"Column {index + 1}" for index in range(len(headers), len(row)))
        data_rows.append(row)

    for row in leading[header_index + 1 :]:
        add(row)
    for row in iterator:
        add(row)
    return headers, data_rows


def read_csv(
    path: Path,
    *,
    source_file: str | None = None,
    row_limit: int = MAX_ROWS_PER_WORKSPACE,
) -> RawTable:
    try:
        data = path.read_bytes()
        encoding = _detect_encoding(data)
        text = data.decode(encoding)
        delimiter = _detect_delimiter(text[:8192])
        parsed_rows = csv_module.reader(
            io.StringIO(text, newline=""), delimiter=delimiter, strict=True
        )
        headers, rows = _clean_rows(parsed_rows, row_limit)
    except (OSError, UnicodeError, csv_module.Error) as error:
        raise ImportFileError(UNREADABLE_FILE_MESSAGE) from error
    return normalize_table(
        name=path.stem,
        source_file=source_file or path.name,
        sheet_name=None,
        headers=headers,
        rows=rows,
    )
