import time
from pathlib import Path

import pytest

from shopilot.importing.limits import ImportFileError
from shopilot.importing.readers import read_file


@pytest.mark.slow
def test_read_and_normalize_20mb_csv_under_30_seconds(tmp_path: Path) -> None:
    path = tmp_path / "large.csv"
    row = "x" * 1023 + "\n"
    repetitions = (20 * 1024 * 1024 - len("note\n")) // len(row)
    with path.open("w", encoding="utf-8", newline="") as stream:
        stream.write("note\n")
        stream.write(row * repetitions)
    assert path.stat().st_size <= 20 * 1024 * 1024

    started = time.perf_counter()
    tables = read_file(path)
    elapsed = time.perf_counter() - started

    assert len(tables[0].rows) == repetitions
    assert elapsed < 30


@pytest.mark.slow
def test_20mb_csv_with_short_rows_rejects_without_reading_all_records(
    tmp_path: Path,
) -> None:
    path = tmp_path / "many-short-rows.csv"
    header = "id\n"
    row = "1\n"
    repetitions = (20 * 1024 * 1024 - len(header)) // len(row)
    with path.open("w", encoding="utf-8", newline="") as stream:
        stream.write(header)
        stream.write(row * repetitions)
    assert path.stat().st_size <= 20 * 1024 * 1024

    started = time.perf_counter()
    with pytest.raises(ImportFileError, match="500.000 dòng"):
        read_file(path)
    elapsed = time.perf_counter() - started

    assert elapsed < 30
