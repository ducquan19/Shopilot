import pytest

from shopilot.importing.header import find_header_index

_HEADER_TABLE: list[tuple[list[list[object]], int]] = [
    ([["Mã đơn", "Ngày"], ["D1", "01/02/2025"]], 0),
    ([["DANH SÁCH HÓA ĐƠN"], ["Mã hóa đơn", "Thời gian"], ["ORD1", "01/02/2025"]], 1),
    ([["Báo cáo"], ["Xuất ngày"], ["Mã", "Tên", "Giá"], ["SP1", "Trà", 45000]], 2),
    ([["Mã đơn", 2025], ["Ngày", "Tiền"], ["D1", 10]], 1),
    ([["Doanh thu"], [1, 2], [3, 4]], 0),
    ([[None, "Mã đơn", "Ngày"], ["", "D1", "01/02/2025"]], 0),
]


@pytest.mark.parametrize(
    ("rows", "expected"),
    _HEADER_TABLE,
    ids=[
        "4-header-first-row",
        "4-header-after-title",
        "4-header-after-two-title-rows",
        "4-header-skips-row-with-numbers",
        "4-header-fallback-first-row",
        "4-header-ignores-empty-cells",
    ],
)
def test_header_row_rules(rows: list[list[object]], expected: int) -> None:
    assert find_header_index(rows) == expected


def test_header_is_searched_only_in_the_first_ten_rows() -> None:
    rows: list[list[object]] = [[f"Dòng tiêu đề {index}"] for index in range(10)]
    rows.append(["Mã đơn", "Ngày"])
    assert find_header_index(rows) == 0
