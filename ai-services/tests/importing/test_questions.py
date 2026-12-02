from datetime import date

import pytest

from shopilot.api.schemas import DataQuestionType
from shopilot.importing.models import RawColumn, RawTable
from shopilot.importing.normalize import normalize_table
from shopilot.importing.questions import (
    detect_table_questions,
    rule_key_for_question,
)
from shopilot.importing.roles import SemanticRole, StagedColumn, StagedTable


def _stage(raw: RawTable, roles: list[SemanticRole | None], *, name: str = "orders") -> StagedTable:
    return StagedTable(
        stagedTableId=f"stage-{name}",
        fileName=raw.source_file,
        sheetName=raw.sheet_name,
        name=name,
        kind="transaction",
        mappingReused=False,
        requiresConfirmation=False,
        columns=[
            StagedColumn(
                name=column.original_name,
                dataType="date"
                if column.inferred_type == "date"
                else "money"
                if column.inferred_type == "money"
                else "text",
                samples=[],
                detectedRole=role,
                confidence=1.0,
                candidateFor=[],
            )
            for column, role in zip(raw.columns, roles, strict=True)
        ],
        warnings=[],
    )


def test_unknown_status_question_uses_rulebook_key_and_options() -> None:
    raw = normalize_table(
        name="orders",
        source_file="orders.csv",
        sheet_name=None,
        headers=["Order ID", "Status"],
        rows=[["1", "On hold"], ["2", "On hold"]],
    )
    staged = _stage(raw, ["record_id", "status"])
    questions = detect_table_questions([(staged, raw)], {}, {})
    question = next(item for item in questions if item.type == DataQuestionType.unknown_status)
    assert question.value == "On hold"
    assert question.affected_rows == 2
    assert [option.value for option in question.options] == [
        "completed",
        "cancelled",
        "returned",
        "pending",
    ]
    assert rule_key_for_question(question, [(staged, raw)]) == ("unknown_status", "on hold")


def test_same_rule_question_is_aggregated_across_tables() -> None:
    first = normalize_table(
        name="orders-a",
        source_file="a.csv",
        sheet_name=None,
        headers=["Order ID", "Status"],
        rows=[["1", "On hold"]],
    )
    second = normalize_table(
        name="orders-b",
        source_file="b.csv",
        sheet_name=None,
        headers=["Order ID", "Status"],
        rows=[["2", "On hold"], ["3", "On hold"]],
    )
    first_stage = _stage(first, ["record_id", "status"], name="orders-a")
    second_stage = _stage(second, ["record_id", "status"], name="orders-b")
    questions = detect_table_questions([(first_stage, first), (second_stage, second)], {}, {})
    status_questions = [item for item in questions if item.type == DataQuestionType.unknown_status]
    assert len(status_questions) == 1
    assert status_questions[0].affected_rows == 3
    assert status_questions[0].staged_table_ids == ["stage-orders-a", "stage-orders-b"]


def test_duplicate_rows_question_is_suppressed_after_rule_exists() -> None:
    raw = normalize_table(
        name="orders",
        source_file="orders.csv",
        sheet_name=None,
        headers=["Order ID", "Amount"],
        rows=[["1", 100], ["1", 100]],
    )
    staged = _stage(raw, ["record_id", "amount"])
    question = next(
        item
        for item in detect_table_questions([(staged, raw)], {}, {})
        if item.type == DataQuestionType.duplicate_rows
    )
    assert question.affected_rows == 1
    assert [option.value for option in question.options] == ["drop", "keep"]
    assert (
        detect_table_questions(
            [(staged, raw)], {}, {rule_key_for_question(question, [(staged, raw)]): "keep"}
        )
        == []
    )


def test_ambiguous_date_question_uses_column_fingerprint_and_name() -> None:
    raw = normalize_table(
        name="orders",
        source_file="orders.csv",
        sheet_name=None,
        headers=["Date"],
        rows=[["01/02/2026"], ["03/04/2026"]],
    )
    assert raw.rows == [["01/02/2026"], ["03/04/2026"]]
    staged = _stage(raw, ["event_time"])
    question = next(
        item
        for item in detect_table_questions([(staged, raw)], {}, {})
        if item.type == DataQuestionType.date_order
    )
    assert question.column == "Date"
    assert question.affected_rows == 2
    assert [option.value for option in question.options] == ["dmy", "mdy"]


def test_table_purpose_rule_suppresses_question() -> None:
    raw = RawTable(
        name="Nhập hàng",
        source_file="nhap-hang.csv",
        sheet_name=None,
        columns=[RawColumn("Date", "date"), RawColumn("Amount", "money")],
        rows=[[date(2026, 1, 1), 100]],
        unknown_status_counts={},
        default_status=None,
    )
    staged = _stage(raw, ["event_time", "amount"], name="nhap-hang")
    questions = detect_table_questions([(staged, raw)], {staged.staged_table_id: True}, {})
    question = next(item for item in questions if item.type == DataQuestionType.table_purpose)
    assert [option.value for option in question.options] == ["sales", "not_sales"]
    key = rule_key_for_question(question, [(staged, raw)])
    assert (
        detect_table_questions([(staged, raw)], {staged.staged_table_id: True}, {key: "not_sales"})
        == []
    )


def test_order_amount_gap_question_uses_both_staged_tables() -> None:
    order = RawTable(
        name="orders",
        source_file="orders.csv",
        sheet_name=None,
        columns=[RawColumn("Order ID", "text"), RawColumn("Amount", "money")],
        rows=[["A", 150], ["B", 100]],
        unknown_status_counts={},
        default_status=None,
    )
    lines = RawTable(
        name="lines",
        source_file="lines.csv",
        sheet_name=None,
        columns=[
            RawColumn("Order ID", "text"),
            RawColumn("Product", "text"),
            RawColumn("Amount", "money"),
        ],
        rows=[["A", "x", 100], ["B", "y", 100]],
        unknown_status_counts={},
        default_status=None,
    )
    order_stage = _stage(order, ["record_id", "amount"], name="orders")
    line_stage = _stage(lines, ["record_id", "product", "amount"], name="lines")
    question = next(
        item
        for item in detect_table_questions([(order_stage, order), (line_stage, lines)], {}, {})
        if item.type == DataQuestionType.order_amount_gap
    )
    assert question.value == "50"
    assert question.affected_rows == 1
    assert question.staged_table_ids == ["stage-orders", "stage-lines"]
    assert [option.value for option in question.options] == ["exclude", "include"]


from shopilot.importing.questions import needs_table_purpose_question  # noqa: E402


@pytest.mark.parametrize(
    ("file_name", "asked"),
    [
        ("SoQuy.xlsx", True),
        ("DanhSachNhapHang.xlsx", True),
        ("so-quy.csv", True),
        ("DanhSachHoaDon.xlsx", False),
    ],
)
def test_table_purpose_hints_match_file_names_without_spaces(file_name: str, asked: bool) -> None:
    """§4 "Non-sales tables": time + money column, names suggesting payments or purchases."""
    raw = RawTable(
        name=file_name.rsplit(".", 1)[0],
        source_file=file_name,
        sheet_name=None,
        columns=[RawColumn("Thời gian", "date"), RawColumn("Giá trị", "money")],
        rows=[[date(2026, 8, 1), 90000]],
        unknown_status_counts={},
        default_status=None,
    )
    staged = _stage(raw, ["event_time", None])  # "Giá trị": money values, no role
    assert needs_table_purpose_question(raw, staged, []) is asked


_UNPARSED_CASES: list[tuple[str, list[object], int]] = [
    # (header, values, unreadable cells) — §4.1 `unparsed_values`
    ("Ngày bán", ["1 thg 6 2025", "Tổng cộng", "3 thg 6 2025"], 1),
    ("Thành tiền", ["120.000đ", "khong-ro", "1tr2"], 1),
    ("Cột số", ["1", "2", "3"], 0),
    ("Ngày bán", ["1 thg 6 2025", "-", None], 0),
    ("Ngày", ["04/05/2026", "03/04/2026"], 0),
]


@pytest.mark.parametrize(
    ("header", "values", "unreadable"),
    _UNPARSED_CASES,
    ids=["date-detected", "money-detected", "all-readable", "placeholders", "ambiguous-order"],
)
def test_unparsed_values_question(header: str, values: list[object], unreadable: int) -> None:
    raw = normalize_table(
        name="orders",
        source_file="orders.csv",
        sheet_name=None,
        headers=["Order ID", header],
        rows=[[str(index), value] for index, value in enumerate(values)],
    )
    staged = _stage(raw, ["record_id", None])
    questions = [
        item
        for item in detect_table_questions([(staged, raw)], {}, {})
        if item.type == DataQuestionType.unparsed_values
    ]
    if not unreadable:
        assert questions == []
        return
    [question] = questions
    assert question.column == header
    assert question.affected_rows == unreadable
    assert [option.value for option in question.options] == ["blank", "drop_rows"]
    assert len(question.examples.rows) == unreadable
    rule = rule_key_for_question(question, [(staged, raw)])
    assert rule[0] == "unparsed_values"
    assert rule[1].endswith(f":{header}")
    # Already covered by a workspace rule → not asked again.
    assert not any(
        item.type == DataQuestionType.unparsed_values
        for item in detect_table_questions([(staged, raw)], {}, {rule: "blank"})
    )
