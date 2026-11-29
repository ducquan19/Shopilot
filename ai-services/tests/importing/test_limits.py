from pathlib import Path

import pytest

from shopilot.importing.limits import (
    MAX_FILE_SIZE_BYTES,
    MAX_ROWS_PER_WORKSPACE,
    ImportFileError,
    validate_batch_size,
    validate_file,
    validate_workspace_rows,
)


@pytest.mark.parametrize(
    ("filename", "size_bytes", "expected"),
    [
        ("orders.xlsx", MAX_FILE_SIZE_BYTES, None),
        ("orders.xls", 1, None),
        ("orders.csv", 1, None),
        ("orders.sql", 1, None),
        ("orders.exe", 1, "Định dạng tệp không được hỗ trợ."),
        ("orders.csv", MAX_FILE_SIZE_BYTES + 1, "Tệp vượt quá giới hạn 20 MB."),
    ],
    ids=[
        "4-format-xlsx",
        "4-format-xls",
        "4-format-csv",
        "4-format-sql",
        "4-format-reject-extension",
        "4-limit-20mb",
    ],
)
def test_file_format_and_size_rules(filename: str, size_bytes: int, expected: str | None) -> None:
    if expected is None:
        validate_file(filename, size_bytes)
    else:
        with pytest.raises(ImportFileError, match=expected):
            validate_file(filename, size_bytes)


@pytest.mark.parametrize(
    ("file_count", "rejected"),
    [(1, False), (10, False), (11, True)],
    ids=["4-limit-one-file", "4-limit-ten-files", "4-limit-eleven-files"],
)
def test_batch_file_count_rule(file_count: int, rejected: bool) -> None:
    if rejected:
        with pytest.raises(ImportFileError, match="tối đa 10 tệp"):
            validate_batch_size(file_count)
    else:
        validate_batch_size(file_count)


@pytest.mark.parametrize(
    ("current_rows", "incoming_rows", "rejected"),
    [
        (0, MAX_ROWS_PER_WORKSPACE, False),
        (MAX_ROWS_PER_WORKSPACE - 1, 1, False),
        (MAX_ROWS_PER_WORKSPACE - 1, 2, True),
    ],
    ids=["4-limit-row-boundary", "4-limit-row-exact", "4-limit-row-overflow"],
)
def test_workspace_row_limit(current_rows: int, incoming_rows: int, rejected: bool) -> None:
    if rejected:
        with pytest.raises(ImportFileError, match="500.000 dòng"):
            validate_workspace_rows(current_rows, incoming_rows)
    else:
        validate_workspace_rows(current_rows, incoming_rows)


def test_read_file_rejects_an_over_limit_file_whole(tmp_path: Path) -> None:
    from shopilot.importing.readers import read_file

    path = tmp_path / "small.csv"
    path.write_text("status\nCompleted\nCancelled\n", encoding="utf-8")
    with pytest.raises(ImportFileError, match="500.000 dòng"):
        read_file(path, current_workspace_rows=MAX_ROWS_PER_WORKSPACE - 1)
