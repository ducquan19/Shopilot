from collections.abc import Iterator
from datetime import date
from pathlib import Path

import pytest

from shopilot.importing.limits import MAX_ROWS_PER_WORKSPACE, ImportFileError
from shopilot.importing.readers import csv as csv_reader
from shopilot.importing.readers import excel as excel_reader
from shopilot.importing.readers import read_file
from shopilot.importing.readers import sql as sql_reader

FIXTURES = Path(__file__).parent.parent / "fixtures" / "files"


def test_excel_reader_creates_tables_for_non_empty_sheets() -> None:
    tables = read_file(FIXTURES / "multi-sheet.xlsx")
    assert [table.name for table in tables] == ["Orders", "Inventory"]
    assert all(table.sheet_name == table.name for table in tables)
    assert tables[0].columns[0].original_name == "Order ID"
    assert tables[0].rows[0][0] == 101
    assert tables[0].source_file == "multi-sheet.xlsx"


def test_excel_checks_sheet_rows_before_pandas_materializes_them(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def should_not_read_excel(*args: object, **kwargs: object) -> None:
        pytest.fail("pandas should not load an over-limit workbook")

    monkeypatch.setattr(excel_reader.pd, "read_excel", should_not_read_excel)
    with pytest.raises(ImportFileError, match="500.000 dòng"):
        excel_reader.read_excel(FIXTURES / "multi-sheet.xlsx", row_limit=1)


def test_shp003_sample_file_fixtures_are_read_with_expected_columns() -> None:
    shopee = read_file(FIXTURES / "shopee-don-hang.xlsx")[0]
    tiktok = read_file(FIXTURES / "tiktok-orders.csv")[0]
    facebook = read_file(FIXTURES / "so-ban-hang-facebook.xlsx")[0]
    products = read_file(FIXTURES / "danh-muc-san-pham.xlsx")[0]
    assert shopee.sheet_name == "Orders"
    assert shopee.name == "shopee-don-hang"  # one sheet: named after the file
    assert shopee.columns[1].inferred_type == "date"
    assert shopee.columns[2].inferred_type == "status"
    assert tiktok.columns[1].inferred_type == "date"
    assert facebook.columns[-1].inferred_type == "money"
    assert products.columns[0].original_name == "Mã hàng"


def test_legacy_xls_reader() -> None:
    table = read_file(FIXTURES / "legacy-sales.xls")[0]
    assert table.columns[0].original_name == "Ngày"
    value = table.rows[0][0]
    assert isinstance(value, date)
    assert value.isoformat() == "2026-11-15"


def test_csv_utf16_semicolon_reader() -> None:
    table = read_file(FIXTURES / "utf16-semicolon.csv")[0]
    assert table.columns[0].original_name == "Ngày"
    assert table.rows[0][1] == "Áo khoác"
    assert table.rows[0][2] == 289_000


def test_csv_windows_1258_reader() -> None:
    table = read_file(FIXTURES / "windows-1258.csv")[0]
    assert table.columns[0].original_name == "Áo"
    assert table.rows[0][0] == "Áo dài"


@pytest.mark.parametrize(
    "delimiter",
    [",", "\t"],
    ids=["4-csv-comma", "4-csv-tab"],
)
def test_csv_delimiter_detection(tmp_path: Path, delimiter: str) -> None:
    path = tmp_path / "delimited.csv"
    path.write_text(
        delimiter.join(["Product", "Amount"]) + "\n" + delimiter.join(["Áo dài", "289k"]) + "\n",
        encoding="utf-8",
    )
    table = read_file(path)[0]
    assert [column.original_name for column in table.columns] == ["Product", "Amount"]
    assert table.rows[0] == ["Áo dài", 289_000]


def test_mysql_sql_dump_reader() -> None:
    table = read_file(FIXTURES / "mysql-dump.sql")[0]
    assert table.name == "orders"
    assert [column.original_name for column in table.columns] == ["id", "status", "amount"]
    assert table.rows == [[1, "completed", 289_000], [2, "cancelled", 50_000]]


def test_sql_insert_count_is_checked_before_duckdb_loads_rows(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def should_not_connect(*args: object, **kwargs: object) -> None:
        pytest.fail("DuckDB should not load an over-limit SQL file")

    monkeypatch.setattr(sql_reader, "connect", should_not_connect)
    with pytest.raises(ImportFileError, match="500.000 dòng"):
        read_file(
            FIXTURES / "mysql-dump.sql",
            current_workspace_rows=MAX_ROWS_PER_WORKSPACE - 1,
        )


def test_postgresql_sql_dump_reader(tmp_path: Path) -> None:
    path = tmp_path / "postgres.sql"
    path.write_text(
        "CREATE TABLE public.orders (id INTEGER, amount TEXT);"
        "INSERT INTO public.orders VALUES (1, '1tr2');",
        encoding="utf-8",
    )
    table = read_file(path)[0]
    assert table.name == "orders"
    assert table.rows == [[1, 1_200_000]]


def test_sql_create_table_allows_standard_timestamp_default(tmp_path: Path) -> None:
    path = tmp_path / "default.sql"
    path.write_text(
        "CREATE TABLE orders (created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);",
        encoding="utf-8",
    )
    table = read_file(path)[0]
    assert table.name == "orders"
    assert table.rows == []


def test_sql_with_forbidden_statement_is_rejected_as_a_whole() -> None:
    with pytest.raises(ImportFileError, match="File SQL chỉ được chứa CREATE TABLE và INSERT"):
        read_file(FIXTURES / "forbidden.sql")


@pytest.mark.parametrize(
    "statement",
    [
        "DROP TABLE orders",
        "UPDATE orders SET status='x'",
        "ATTACH 'x' AS x",
        "COPY orders TO 'x'",
        "SET schema='x'",
    ],
    ids=["4-sql-drop", "4-sql-update", "4-sql-attach", "4-sql-copy", "4-sql-set"],
)
def test_each_forbidden_sql_statement_rejects_file(tmp_path: Path, statement: str) -> None:
    path = tmp_path / "forbidden.sql"
    path.write_text(f"CREATE TABLE orders (id INT); {statement};", encoding="utf-8")
    with pytest.raises(ImportFileError, match="File SQL chỉ được chứa CREATE TABLE và INSERT"):
        read_file(path)


@pytest.mark.parametrize(
    "statement",
    [
        "CREATE TABLE orders AS SELECT * FROM read_csv('secret.csv')",
        "CREATE TABLE orders (value VARCHAR DEFAULT read_csv('secret.csv'))",
        "INSERT INTO orders VALUES (read_csv('secret.csv'))",
    ],
    ids=[
        "4-sql-create-table-function",
        "4-sql-create-default-function",
        "4-sql-insert-function",
    ],
)
def test_sql_cannot_execute_table_functions(tmp_path: Path, statement: str) -> None:
    path = tmp_path / "function.sql"
    path.write_text(statement, encoding="utf-8")
    with pytest.raises(ImportFileError, match="File SQL chỉ được chứa CREATE TABLE và INSERT"):
        read_file(path)


def test_empty_file_has_a_clear_vietnamese_error() -> None:
    with pytest.raises(ImportFileError, match="Tệp trống hoặc không thể đọc được"):
        read_file(FIXTURES / "empty.csv")


def test_csv_stops_iteration_at_the_first_over_limit_row(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "short-rows.csv"
    path.write_text("status\nCompleted\nCancelled\n", encoding="utf-8")
    consumed_rows = 0

    def fake_reader(*args: object, **kwargs: object) -> Iterator[list[str]]:
        def rows() -> Iterator[list[str]]:
            nonlocal consumed_rows
            for row in [["status"], ["Completed"], ["Cancelled"]]:
                consumed_rows += 1
                yield row
            raise AssertionError("CSV reader consumed rows after rejecting the file")

        return rows()

    monkeypatch.setattr(csv_reader.csv_module, "reader", fake_reader)
    with pytest.raises(ImportFileError, match="500.000 dòng"):
        read_file(path, current_workspace_rows=MAX_ROWS_PER_WORKSPACE - 1)
    assert consumed_rows == 3


def test_wrong_extension_has_a_clear_vietnamese_error(tmp_path: Path) -> None:
    path = tmp_path / "orders.txt"
    path.write_text("id\n1\n", encoding="utf-8")
    with pytest.raises(ImportFileError, match="Định dạng tệp không được hỗ trợ"):
        read_file(path)


def test_unreadable_excel_has_a_clear_vietnamese_error(tmp_path: Path) -> None:
    path = tmp_path / "broken.xlsx"
    path.write_bytes(b"not an Excel workbook")
    with pytest.raises(ImportFileError, match="Tệp trống hoặc không thể đọc được"):
        read_file(path)


def test_pos_excel_export_skips_title_rows_and_parses_values() -> None:
    table = read_file(FIXTURES / "pos-hoa-don.xlsx")[0]
    assert [column.original_name for column in table.columns] == [
        "Mã hóa đơn",
        "Thời gian",
        "Khách hàng",
        "Tổng tiền hàng",
        "Giảm giá",
        "Tổng sau giảm giá",
        "Trạng thái",
    ]
    assert len(table.rows) == 5
    assert table.columns[1].inferred_type == "date"
    assert table.columns[6].inferred_type == "status"
    assert [row[1] for row in table.rows[:2]] == [date(2025, 2, 1), date(2025, 2, 1)]
    assert table.rows[1][5] == 60_000
    assert [row[6] for row in table.rows] == [
        "completed",
        "completed",
        "cancelled",
        "returned",
        "pending",
    ]
    assert table.unknown_status_counts == {}


def test_pos_csv_export_skips_title_rows() -> None:
    table = read_file(FIXTURES / "pos-chi-tiet.csv")[0]
    assert table.columns[0].original_name == "Mã hóa đơn"
    assert len(table.rows) == 2
    assert table.rows[0][6] == 45_000


def test_excel_row_limit_does_not_count_title_rows() -> None:
    tables = excel_reader.read_excel(FIXTURES / "pos-hoa-don.xlsx", row_limit=5)
    assert len(tables[0].rows) == 5
