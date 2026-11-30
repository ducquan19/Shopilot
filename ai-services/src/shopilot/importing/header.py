"""Header-row detection for exported files (specs/domains.md §4 "Header row")."""

from collections.abc import Sequence

HEADER_SEARCH_ROWS = 10


def _is_empty(value: object) -> bool:
    return value is None or (isinstance(value, str) and not value.strip())


def is_empty_row(row: Sequence[object]) -> bool:
    return all(_is_empty(value) for value in row)


def is_header_candidate(row: Sequence[object]) -> bool:
    cells = [value for value in row if not _is_empty(value)]
    return len(cells) >= 2 and all(isinstance(value, str) for value in cells)


def find_header_index(rows: Sequence[Sequence[object]]) -> int:
    """Index in ``rows`` of the header: the first of the first 10 non-empty rows with at least
    2 non-empty cells that are all text; otherwise the first non-empty row."""
    first_non_empty: int | None = None
    seen = 0
    for index, row in enumerate(rows):
        if is_empty_row(row):
            continue
        if first_non_empty is None:
            first_non_empty = index
        if is_header_candidate(row):
            return index
        seen += 1
        if seen >= HEADER_SEARCH_ROWS:
            break
    return 0 if first_non_empty is None else first_non_empty
