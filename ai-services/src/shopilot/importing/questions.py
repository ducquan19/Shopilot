"""Contract-shaped questions and rule keys for import-time decisions."""

import hashlib
import json
import unicodedata
from collections import Counter
from collections.abc import Mapping, Sequence
from datetime import date, datetime
from decimal import Decimal

from shopilot.api.schemas import (
    ColumnSpec,
    DataQuestion,
    DataQuestionOption,
    DataQuestionType,
    Format,
    RowSet,
)
from shopilot.importing.models import RawTable
from shopilot.importing.normalize import is_unparsed, numeric_day_month
from shopilot.importing.roles import ExistingOrderTable, StagedTable, column_set_fingerprint

_NON_SALES_TERMS = (
    "nhap hang",
    "ncc",
    "nha cung cap",
    "tra hang",
    "hoan tra",
    "phieu tra",
    "so quy",
    "phieu thu",
    "phieu chi",
    "ton kho",
)

_STATUS_OPTIONS = (
    DataQuestionOption(value="completed", label="Hoàn thành"),
    DataQuestionOption(value="cancelled", label="Đã hủy"),
    DataQuestionOption(value="returned", label="Trả hàng"),
    DataQuestionOption(value="pending", label="Đang chờ"),
)


def _norm(value: str) -> str:
    normalized = unicodedata.normalize(
        "NFKD", unicodedata.normalize("NFC", value).replace("đ", "d").replace("Đ", "D")
    )
    without_marks = "".join(
        character for character in normalized if not unicodedata.combining(character)
    )
    return without_marks.casefold()


def has_order_relationship(
    raw: RawTable,
    staged: StagedTable,
    order_tables: Sequence[ExistingOrderTable],
) -> bool:
    record_index = next(
        (
            index
            for index, column in enumerate(staged.columns)
            if column.detected_role == "record_id"
        ),
        None,
    )
    if record_index is None:
        return False
    raw_ids = [
        str(row[record_index]).strip()
        for row in raw.rows
        if record_index < len(row) and row[record_index] is not None
    ]
    if not raw_ids:
        return False
    for order_table in order_tables:
        order_ids = {str(value).strip() for value in order_table.record_ids if value is not None}
        if order_ids and sum(value in order_ids for value in raw_ids) / len(raw_ids) >= 0.95:
            return True
    return False


def needs_table_purpose_question(
    raw: RawTable,
    staged: StagedTable,
    order_tables: Sequence[ExistingOrderTable],
) -> bool:
    roles = {column.detected_role for column in staged.columns}
    has_time = "event_time" in roles
    # A money column is one with a money role or with money values (§4 "Non-sales tables").
    has_money = bool({"amount", "unit_price", "cost"}.intersection(roles)) or any(
        column.inferred_type == "money" for column in raw.columns
    )
    if not has_time or not has_money:
        return False
    names = " ".join(
        [
            raw.source_file,
            raw.name,
            raw.sheet_name or "",
            *(column.original_name for column in raw.columns),
        ]
    )
    # File names are often written without spaces ("DanhSachNhapHang", "SoQuy", "BaoCaoTonKho").
    compact = _norm(names).replace(" ", "").replace("_", "").replace("-", "")
    has_non_sales_hint = any(
        term in _norm(names) or term.replace(" ", "") in compact for term in _NON_SALES_TERMS
    )
    return has_non_sales_hint or has_order_relationship(raw, staged, order_tables)


def _sample_value(value: object) -> str | float | bool | None:
    if value is None or isinstance(value, (str, float, bool)):
        return value
    if isinstance(value, (int, Decimal)):
        return float(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    return str(value)


def table_purpose_question(raw: RawTable, staged: StagedTable) -> DataQuestion:
    fingerprint = column_set_fingerprint([column.original_name for column in raw.columns])
    identifier = hashlib.sha256(f"table_purpose:{fingerprint}".encode()).hexdigest()[:24]
    columns = [
        ColumnSpec(
            key=f"column_{index}",
            label=column.original_name,
            format=(
                Format.money
                if staged.columns[index].data_type == "money"
                else Format.date
                if staged.columns[index].data_type == "date"
                else Format.datetime
                if staged.columns[index].data_type == "datetime"
                else Format.number
                if staged.columns[index].data_type in {"integer", "decimal"}
                else Format.text
            ),
        )
        for index, column in enumerate(raw.columns)
    ]
    examples = [
        {f"column_{index}": _sample_value(value) for index, value in enumerate(row[: len(columns)])}
        for row in raw.rows[:5]
    ]
    return DataQuestion.model_validate(
        {
            "id": f"table-purpose-{identifier}",
            "type": DataQuestionType.table_purpose.value,
            "prompt": f'Bảng "{staged.name}" có phải là dữ liệu đơn bán hàng không?',
            "stagedTableIds": [staged.staged_table_id],
            "column": None,
            "value": None,
            "affectedRows": max(1, len(raw.rows)),
            "examples": RowSet(columns=columns, rows=examples),
            "options": [
                DataQuestionOption(value="sales", label="Đơn bán hàng"),
                DataQuestionOption(
                    value="not_sales",
                    label="Không phải đơn bán hàng (nhập hàng, trả hàng, thu chi, tồn kho…)",
                ),
            ],
        }
    )


def _key(type_name: str, *parts: str) -> str:
    return ":".join((type_name, *parts))


def _status_rule_key(value: str) -> str:
    return unicodedata.normalize("NFC", value).strip().casefold()


def rule_key_for_question(
    question: DataQuestion, staged_tables: Sequence[tuple[StagedTable, RawTable]]
) -> tuple[str, str]:
    """Build the domain rule key represented by a submitted question."""
    by_id = {staged.staged_table_id: (staged, raw) for staged, raw in staged_tables}
    first = by_id[question.staged_table_ids[0]][1]
    fingerprint = column_set_fingerprint([column.original_name for column in first.columns])
    if question.type == DataQuestionType.table_purpose:
        return "table_purpose", fingerprint
    if question.type == DataQuestionType.unknown_status:
        return "unknown_status", _status_rule_key(question.value or "")
    if question.type == DataQuestionType.duplicate_rows:
        return "duplicate_rows", fingerprint
    if question.type == DataQuestionType.date_order:
        return "date_order", _key(fingerprint, question.column or "")
    if question.type == DataQuestionType.unparsed_values:
        return "unparsed_values", _key(fingerprint, question.column or "")
    if question.type == DataQuestionType.order_amount_gap:
        return "order_amount_gap", _key(fingerprint, question.value or "")
    raise ValueError("Unsupported import question type")


def detect_table_questions(
    staged_tables: Sequence[tuple[StagedTable, RawTable]],
    table_purpose_required: Mapping[str, bool],
    known_rules: Mapping[tuple[str, str], str],
) -> list[DataQuestion]:
    """Find fixed-template import questions whose workspace rules are not known."""
    questions: list[DataQuestion] = []
    for staged, raw in staged_tables:
        fingerprint = column_set_fingerprint([column.original_name for column in raw.columns])
        if table_purpose_required.get(staged.staged_table_id, False):
            rule = ("table_purpose", fingerprint)
            if rule not in known_rules:
                questions.append(table_purpose_question(raw, staged))

        row_signatures = [
            json.dumps([_sample_value(value) for value in row], ensure_ascii=False, sort_keys=True)
            for row in raw.rows
        ]
        duplicate_indexes: list[int] = []
        seen: set[str] = set()
        for index, signature in enumerate(row_signatures):
            if signature in seen:
                duplicate_indexes.append(index)
            else:
                seen.add(signature)
        duplicate_key = ("duplicate_rows", fingerprint)
        if duplicate_indexes and duplicate_key not in known_rules:
            question_id = hashlib.sha256(f"duplicate_rows:{fingerprint}".encode()).hexdigest()[:24]
            questions.append(
                _row_question(
                    question_id=f"duplicate-rows-{question_id}",
                    question_type=DataQuestionType.duplicate_rows,
                    prompt=(
                        f'Bảng "{staged.name}" có {len(duplicate_indexes)} dòng trùng nhau. '
                        "Bạn muốn xử lý thế nào?"
                    ),
                    staged=staged,
                    raw=raw,
                    examples=[raw.rows[index] for index in duplicate_indexes[:5]],
                    affected_rows=len(duplicate_indexes),
                    options=[
                        DataQuestionOption(value="drop", label="Bị trùng, chỉ giữ một dòng"),
                        DataQuestionOption(value="keep", label="Là các lần bán riêng, giữ tất cả"),
                    ],
                )
            )

        status_index = next(
            (
                index
                for index, column in enumerate(staged.columns)
                if column.detected_role == "status"
            ),
            None,
        )
        if status_index is not None:
            status_column_index = status_index
            unknowns: Counter[str] = Counter()
            examples_by_value: dict[str, list[list[object]]] = {}
            for row in raw.rows:
                value = row[status_index] if status_index < len(row) else None
                if (
                    isinstance(value, str)
                    and value.strip()
                    and value.casefold() not in {"completed", "cancelled", "returned", "pending"}
                ):
                    normalized = _status_rule_key(str(value))
                    unknowns[normalized] += 1
                    examples_by_value.setdefault(normalized, []).append(row)
            for normalized, count in unknowns.items():
                if ("unknown_status", normalized) in known_rules:
                    continue
                display_value = next(
                    (
                        str(row[status_index])
                        for row in raw.rows
                        if status_index < len(row)
                        and isinstance(row[status_index], str)
                        and _status_rule_key(str(row[status_column_index])) == normalized
                    ),
                    normalized,
                )
                question_id = hashlib.sha256(f"status:{normalized}".encode()).hexdigest()[:24]
                questions.append(
                    _row_question(
                        question_id=f"unknown-status-{question_id}",
                        question_type=DataQuestionType.unknown_status,
                        prompt=(
                            f'Trạng thái "{display_value}" chưa được nhận diện. '
                            "Trạng thái này có nghĩa là gì?"
                        ),
                        staged=staged,
                        raw=raw,
                        examples=examples_by_value[normalized][:5],
                        affected_rows=count,
                        options=list(_STATUS_OPTIONS),
                        column=staged.columns[status_index].name,
                        value=display_value,
                    )
                )

        for index, raw_column in enumerate(raw.columns):
            if raw_column.inferred_type != "date":
                continue
            proven = False
            ambiguous_values: list[object] = []
            for row in raw.rows:
                value = row[index] if index < len(row) else None
                parts = numeric_day_month(value)
                if parts is None:
                    continue
                first, second = parts
                if first > 12 and second <= 12:
                    proven = True
                elif second > 12 and first <= 12:
                    proven = True
                elif first <= 12 and second <= 12:
                    ambiguous_values.append(value)
            date_rule_key = ("date_order", _key(fingerprint, raw_column.original_name))
            if ambiguous_values and not proven and date_rule_key not in known_rules:
                question_id = hashlib.sha256(
                    f"date:{fingerprint}:{raw_column.original_name}".encode()
                ).hexdigest()[:24]
                questions.append(
                    _row_question(
                        question_id=f"date-order-{question_id}",
                        question_type=DataQuestionType.date_order,
                        prompt=(
                            f'Cột "{raw_column.original_name}" có ngày chưa rõ thứ tự ngày/tháng. '
                            "Bạn muốn đọc theo thứ tự nào?"
                        ),
                        staged=staged,
                        raw=raw,
                        examples=[
                            row
                            for row in raw.rows
                            if index < len(row) and row[index] in ambiguous_values
                        ][:5],
                        affected_rows=len(ambiguous_values),
                        options=[
                            DataQuestionOption(value="dmy", label="Ngày trước, tháng sau (31/01)"),
                            DataQuestionOption(value="mdy", label="Tháng trước, ngày sau (01/31)"),
                        ],
                        column=raw_column.original_name,
                    )
                )

        questions.extend(_unparsed_questions(staged, raw, fingerprint, known_rules))

    questions.extend(_order_gap_questions(staged_tables, known_rules))
    merged: dict[tuple[str, str], DataQuestion] = {}
    for question in questions:
        rule_type, rule_key = rule_key_for_question(question, staged_tables)
        key = (rule_type, rule_key)
        previous = merged.get(key)
        if previous is None:
            merged[key] = question
            continue
        example_rows = [*previous.examples.rows, *question.examples.rows][:5]
        merged[key] = previous.model_copy(
            update={
                "staged_table_ids": list(
                    dict.fromkeys([*previous.staged_table_ids, *question.staged_table_ids])
                ),
                "affected_rows": previous.affected_rows + question.affected_rows,
                "examples": previous.examples.model_copy(update={"rows": example_rows}),
            }
        )
    return list(merged.values())


_PARSED_KIND = {"date": "ngày", "money": "số tiền", "number": "số"}


def _unparsed_questions(
    staged: StagedTable,
    raw: RawTable,
    fingerprint: str,
    known_rules: Mapping[tuple[str, str], str],
) -> list[DataQuestion]:
    """`unparsed_values` (§4.1): cells of a date, money or number column that cannot be read."""
    questions: list[DataQuestion] = []
    for index, raw_column in enumerate(raw.columns):
        kind = _PARSED_KIND.get(raw_column.inferred_type)
        if kind is None:
            continue
        rule_key = ("unparsed_values", _key(fingerprint, raw_column.original_name))
        if rule_key in known_rules:
            continue
        unreadable = [
            row
            for row in raw.rows
            if index < len(row) and is_unparsed(row[index], raw_column.inferred_type)
        ]
        if not unreadable:
            continue
        question_id = hashlib.sha256(
            f"unparsed:{fingerprint}:{raw_column.original_name}".encode()
        ).hexdigest()[:24]
        questions.append(
            _row_question(
                question_id=f"unparsed-values-{question_id}",
                question_type=DataQuestionType.unparsed_values,
                prompt=(
                    f'Cột "{raw_column.original_name}" có {len(unreadable)} ô không đọc được '
                    f"thành {kind}. Bạn muốn xử lý thế nào?"
                ),
                staged=staged,
                raw=raw,
                examples=unreadable[:5],
                affected_rows=len(unreadable),
                options=[
                    DataQuestionOption(value="blank", label="Để trống các ô này, vẫn giữ dòng"),
                    DataQuestionOption(value="drop_rows", label="Bỏ các dòng có ô này"),
                ],
                column=raw_column.original_name,
            )
        )
    return questions


def _row_question(
    *,
    question_id: str,
    question_type: DataQuestionType,
    prompt: str,
    staged: StagedTable,
    raw: RawTable,
    examples: Sequence[Sequence[object]],
    affected_rows: int,
    options: list[DataQuestionOption],
    column: str | None = None,
    value: str | None = None,
    staged_table_ids: list[str] | None = None,
) -> DataQuestion:
    columns = [
        ColumnSpec(
            key=f"column_{index}",
            label=raw_column.original_name,
            format=Format.text,
        )
        for index, raw_column in enumerate(raw.columns)
    ]
    rows = [
        {f"column_{index}": _sample_value(value) for index, value in enumerate(row[: len(columns)])}
        for row in examples[:5]
    ]
    return DataQuestion.model_validate(
        {
            "id": question_id,
            "type": question_type.value,
            "prompt": prompt,
            "stagedTableIds": staged_table_ids or [staged.staged_table_id],
            "column": column,
            "value": value,
            "affectedRows": max(1, affected_rows),
            "examples": RowSet(columns=columns, rows=rows),
            "options": options,
        }
    )


def _order_gap_questions(
    staged_tables: Sequence[tuple[StagedTable, RawTable]],
    known_rules: Mapping[tuple[str, str], str],
) -> list[DataQuestion]:
    orders = [
        (staged, raw)
        for staged, raw in staged_tables
        if {column.detected_role for column in staged.columns}.issuperset({"record_id", "amount"})
        and "product" not in {column.detected_role for column in staged.columns}
    ]
    lines = [
        (staged, raw)
        for staged, raw in staged_tables
        if {column.detected_role for column in staged.columns}.issuperset({"record_id", "product"})
    ]
    questions: list[DataQuestion] = []
    for order_staged, order_raw in orders:
        order_roles = {
            column.detected_role: index for index, column in enumerate(order_staged.columns)
        }
        amount_index = order_roles.get("amount")
        record_index = order_roles.get("record_id")
        if amount_index is None or record_index is None:
            continue
        order_amounts: dict[str, Decimal] = {}
        for row in order_raw.rows:
            if max(amount_index, record_index) >= len(row):
                continue
            try:
                order_amounts[str(row[record_index])] = Decimal(str(row[amount_index]))
            except Exception:
                continue
        for line_staged, line_raw in lines:
            line_roles = {
                column.detected_role: index for index, column in enumerate(line_staged.columns)
            }
            line_record = line_roles.get("record_id")
            line_amount = line_roles.get("amount")
            quantity = line_roles.get("quantity")
            unit_price = line_roles.get("unit_price")
            if line_record is None or (
                line_amount is None and (quantity is None or unit_price is None)
            ):
                continue
            totals: dict[str, Decimal] = {}
            for row in line_raw.rows:
                if line_record >= len(row):
                    continue
                try:
                    if line_amount is not None:
                        amount = Decimal(str(row[line_amount]))
                    else:
                        if quantity is None or unit_price is None:
                            continue
                        amount = Decimal(str(row[quantity])) * Decimal(str(row[unit_price]))
                    order_id = str(row[line_record])
                    totals[order_id] = totals.get(order_id, Decimal(0)) + amount
                except Exception:
                    continue
            gaps: Counter[Decimal] = Counter()
            for record_id, total in totals.items():
                if record_id in order_amounts:
                    gap = order_amounts[record_id] - total
                    if gap:
                        gaps[gap] += 1
            order_count = max(1, len(order_amounts))
            for gap, count in gaps.most_common(3):
                if count / order_count < 0.01:
                    continue
                gap_value = format(gap.normalize(), "f")
                order_fingerprint = column_set_fingerprint(
                    [column.original_name for column in order_raw.columns]
                )
                if ("order_amount_gap", _key(order_fingerprint, gap_value)) in known_rules:
                    continue
                display_gap = f"{int(gap):,}".replace(",", ".")
                question_id = hashlib.sha256(
                    f"gap:{order_fingerprint}:{gap_value}".encode()
                ).hexdigest()[:24]
                questions.append(
                    _row_question(
                        question_id=f"order-amount-gap-{question_id}",
                        question_type=DataQuestionType.order_amount_gap,
                        prompt=(
                            f"{count} đơn có thêm {display_gap}đ không thuộc món nào. "
                            "Khoản này là gì?"
                        ),
                        staged=order_staged,
                        raw=order_raw,
                        examples=[
                            row
                            for row in order_raw.rows
                            if len(row) > record_index and str(row[record_index]) in totals
                        ][:5],
                        affected_rows=count,
                        options=[
                            DataQuestionOption(
                                value="exclude",
                                label="Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu",
                            ),
                            DataQuestionOption(
                                value="include",
                                label="Thu nhập của cửa hàng (phụ thu), tính vào doanh thu",
                            ),
                        ],
                        value=gap_value,
                        staged_table_ids=[
                            order_staged.staged_table_id,
                            line_staged.staged_table_id,
                        ],
                    )
                )
    return questions
