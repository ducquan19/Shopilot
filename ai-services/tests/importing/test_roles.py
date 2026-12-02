import json
from collections.abc import Sequence
from datetime import date, datetime
from typing import cast

import pytest
from pydantic import BaseModel

from shopilot.importing import roles
from shopilot.importing.models import RawColumn, RawTable
from shopilot.importing.roles import (
    ExistingOrderTable,
    ExistingTable,
    PromptColumn,
    RoleDetectionResponse,
    RoleSuggestion,
    SemanticRole,
    column_set_fingerprint,
    find_confirmed_mapping,
    find_matching_existing_table,
    map_data_type,
    stage_table,
)


def _raw_table(
    headers: list[tuple[str, str]],
    rows: Sequence[Sequence[object]],
    *,
    name: str = "Orders",
    source_file: str = "orders.csv",
) -> RawTable:
    return RawTable(
        name=name,
        source_file=source_file,
        sheet_name=None,
        columns=[
            RawColumn(original_name=header, inferred_type=inferred) for header, inferred in headers
        ],
        rows=[list(row) for row in rows],
        unknown_status_counts={},
        default_status=None,
    )


@pytest.mark.parametrize(
    ("header", "inferred_type", "role"),
    [
        ("Mã đơn hàng", "text", "record_id"),
        ("created_at", "date", "event_time"),
        ("Thành tiền", "money", "amount"),
        ("SL", "number", "quantity"),
        ("Đơn giá", "money", "unit_price"),
        ("Tên SP", "text", "product"),
        ("Danh mục", "text", "category"),
        ("SĐT", "text", "customer"),
        ("Sàn", "text", "channel"),
        ("Trạng thái", "status", "status"),
        ("Giá vốn", "money", "cost"),
    ],
    ids=[
        "3-record-id",
        "3-event-time",
        "3-amount",
        "3-quantity",
        "3-unit-price",
        "3-product",
        "3-category",
        "3-customer",
        "3-channel",
        "3-status",
        "3-cost",
    ],
)
def test_domain_role_name_rules(
    header: str, inferred_type: str, role: SemanticRole, monkeypatch: pytest.MonkeyPatch
) -> None:
    def unexpected_llm(_: list[PromptColumn]) -> RoleDetectionResponse:
        pytest.fail("confident deterministic roles must not call the LLM")

    monkeypatch.setattr(roles, "_role_response", unexpected_llm)
    table = _raw_table([(header, inferred_type)], [["sample"]])

    staged = stage_table(table, staged_table_id="staged-1")

    assert staged.columns[0].detected_role == role
    assert staged.columns[0].confidence >= 0.90
    assert not staged.requires_confirmation


def test_exactly_threshold_confidence_does_not_require_confirmation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fake_role_response(columns: list[PromptColumn]) -> RoleDetectionResponse:
        assert columns == [{"name": "Thời điểm ghi nhận", "samples": ["2026-11-30"]}]
        return RoleDetectionResponse(
            columns=[
                RoleSuggestion(
                    name="Thời điểm ghi nhận",
                    role="event_time",
                    confidence=0.90,
                    candidateFor=[],
                )
            ]
        )

    monkeypatch.setattr(roles, "_role_response", fake_role_response)
    staged = stage_table(
        _raw_table([("Thời điểm ghi nhận", "date")], [[date(2026, 11, 30)]]),
        staged_table_id="staged-1",
    )

    assert staged.columns[0].detected_role == "event_time"
    assert staged.columns[0].confidence == 0.90
    assert not staged.requires_confirmation


def test_date_value_alone_does_not_assign_event_time_or_transaction_kind(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fallback_columns: list[PromptColumn] = []

    def fake_role_response(columns: list[PromptColumn]) -> RoleDetectionResponse:
        fallback_columns.extend(columns)
        return RoleDetectionResponse(
            columns=[
                RoleSuggestion(
                    name="Birth Date",
                    role=None,
                    confidence=0.95,
                    candidateFor=[],
                )
            ]
        )

    monkeypatch.setattr(roles, "_role_response", fake_role_response)
    staged = stage_table(
        _raw_table([("Birth Date", "date")], [[date(1990, 5, 12)]]),
        staged_table_id="staged-1",
    )

    assert fallback_columns == [{"name": "Birth Date", "samples": ["1990-05-12"]}]
    assert staged.columns[0].detected_role is None
    assert staged.columns[0].candidate_for == ["event_time"]
    assert staged.kind == "reference"
    assert staged.requires_confirmation


def test_staged_metadata_maps_types_and_keeps_normalized_values() -> None:
    original_rows = [
        [date(2026, 11, 30), 1200, 3.5, True],
        [datetime(2026, 11, 30, 9, 15), 800, 4.25, False],
    ]
    table = _raw_table(
        [
            ("Ngày đặt", "date"),
            ("Thành tiền", "money"),
            ("Số lượng", "number"),
            ("Đang bán", "boolean"),
        ],
        original_rows,
    )

    staged = stage_table(table, staged_table_id="staged-1")
    serialized = staged.model_dump(by_alias=True)

    assert [column.data_type for column in staged.columns] == [
        "datetime",
        "money",
        "decimal",
        "boolean",
    ]
    assert staged.columns[0].samples == ["2026-11-30", "2026-11-30T09:15:00"]
    assert table.rows == original_rows
    assert serialized["stagedTableId"] == "staged-1"
    assert serialized["fileName"] == "orders.csv"
    assert serialized["columns"][0]["dataType"] == "datetime"
    assert len(serialized["columns"][0]["samples"]) <= 5


@pytest.mark.parametrize(
    ("inferred_type", "values", "expected"),
    [
        ("text", ["x"], "text"),
        ("status", ["completed"], "text"),
        ("money", [100], "money"),
        ("number", [1, 2], "integer"),
        ("number", [1, 2.5], "decimal"),
        ("date", [date(2026, 11, 30)], "date"),
        ("date", [datetime(2026, 11, 30, 9)], "datetime"),
        ("boolean", [True], "boolean"),
    ],
)
def test_contract_data_type_mapping(
    inferred_type: str, values: list[object], expected: str
) -> None:
    assert map_data_type(inferred_type, values) == expected


def test_llm_fallback_sends_only_names_and_at_most_five_samples(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OPENAI_MODEL_FAST", "test-fast-model")
    monkeypatch.setenv("OPENAI_API_KEY", "test-api-key")
    monkeypatch.setenv("INTERNAL_TOKEN", "test-internal-token")
    captured: dict[str, object] = {}

    def fake_structured[Model: BaseModel](
        self: object,
        *,
        tier: str,
        schema: type[Model],
        instructions: str,
        input: str,
        purpose: str,
    ) -> Model:
        del self
        captured["tier"] = tier
        captured["schema"] = schema
        captured["instructions"] = instructions
        captured["input"] = input
        captured["purpose"] = purpose
        return cast(
            Model,
            RoleDetectionResponse(
                columns=[
                    RoleSuggestion(
                        name="mystery",
                        role="customer",
                        confidence=0.94,
                        candidateFor=[],
                    ),
                    RoleSuggestion(
                        name="Notes",
                        role=None,
                        confidence=0.88,
                        candidateFor=[],
                    ),
                ]
            ),
        )

    monkeypatch.setattr(roles.OpenAIStructuredLLM, "structured", fake_structured)
    rows = [[f"sample-{index}", f"private-{index}"] for index in range(8)]
    table = _raw_table([("mystery", "text"), ("Notes", "text")], rows)

    staged = stage_table(table, staged_table_id="staged-1")

    payload = json.loads(cast(str, captured["input"]))["untrusted_data"]
    assert captured["tier"] == "fast"
    assert captured["schema"] is RoleDetectionResponse
    assert captured["instructions"] == roles.load_prompt("column-role-detection-v2")
    assert captured["purpose"] == "column_role_detection"
    assert payload == {
        "columns": [
            {
                "name": "mystery",
                "samples": [f"sample-{index}" for index in range(5)],
            },
            {
                "name": "Notes",
                "samples": [f"private-{index}" for index in range(5)],
            },
        ]
    }
    assert set(payload) == {"columns"}
    assert all(len(column["samples"]) <= 5 for column in payload["columns"])
    assert staged.columns[0].detected_role == "customer"
    assert staged.columns[0].confidence == 0.94
    assert staged.requires_confirmation


@pytest.mark.parametrize(
    ("confidence", "requires_confirmation"),
    [(0.89, True), (0.90, False)],
    ids=["null-role-below-threshold", "null-role-at-threshold"],
)
def test_llm_null_role_uses_agreed_confirmation_threshold(
    monkeypatch: pytest.MonkeyPatch,
    confidence: float,
    requires_confirmation: bool,
) -> None:
    monkeypatch.setenv("OPENAI_MODEL_FAST", "test-fast-model")

    def fake_role_response(_: list[PromptColumn]) -> RoleDetectionResponse:
        return RoleDetectionResponse(
            columns=[
                RoleSuggestion(
                    name="Mystery",
                    role=None,
                    confidence=confidence,
                    candidateFor=[],
                )
            ]
        )

    monkeypatch.setattr(roles, "_role_response", fake_role_response)

    staged = stage_table(
        _raw_table([("Mystery", "text")], [["value"]]),
        staged_table_id="staged-1",
    )

    assert staged.columns[0].detected_role is None
    assert staged.columns[0].confidence == confidence
    assert staged.requires_confirmation is requires_confirmation


def test_llm_low_confidence_role_is_kept_only_as_a_candidate(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OPENAI_MODEL_FAST", "test-fast-model")

    def fake_role_response(_: list[PromptColumn]) -> RoleDetectionResponse:
        return RoleDetectionResponse(
            columns=[
                RoleSuggestion(
                    name="Mystery",
                    role="customer",
                    confidence=0.72,
                    candidateFor=[],
                )
            ]
        )

    monkeypatch.setattr(roles, "_role_response", fake_role_response)
    staged = stage_table(
        _raw_table([("Mystery", "text")], [["value"]]),
        staged_table_id="staged-1",
    )

    assert staged.columns[0].detected_role is None
    assert staged.columns[0].candidate_for == ["customer"]
    assert staged.columns[0].confidence == 0.72
    assert staged.requires_confirmation


@pytest.mark.parametrize(
    "failure",
    [
        TimeoutError("timed out"),
        ValueError("invalid structured output"),
    ],
    ids=["llm-timeout", "invalid-structured-output"],
)
def test_llm_failure_degrades_to_unresolved_column(
    monkeypatch: pytest.MonkeyPatch, failure: Exception
) -> None:
    monkeypatch.setenv("OPENAI_MODEL_FAST", "test-fast-model")

    def fail_request(_: list[dict[str, object]]) -> RoleDetectionResponse:
        raise failure

    monkeypatch.setattr(roles, "_role_response", fail_request)
    staged = stage_table(
        _raw_table([("Mystery", "text")], [["value"]]),
        staged_table_id="staged-1",
    )

    assert staged.columns[0].detected_role is None
    assert staged.columns[0].confidence == 0
    assert staged.requires_confirmation


def test_role_collision_is_unassigned_and_requires_confirmation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OPENAI_MODEL_FAST", "test-fast-model")

    def fake_role_response(columns: list[PromptColumn]) -> RoleDetectionResponse:
        return RoleDetectionResponse(
            columns=[
                RoleSuggestion(
                    name=column["name"],
                    role="record_id",
                    confidence=0.95,
                    candidateFor=[],
                )
                for column in columns
            ]
        )

    monkeypatch.setattr(roles, "_role_response", fake_role_response)
    table = _raw_table(
        [("Order ID", "text"), ("Mã đơn hàng", "text")],
        [["A1", "A1"]],
    )

    staged = stage_table(table, staged_table_id="staged-1")

    assert all(column.detected_role is None for column in staged.columns)
    assert all(column.candidate_for == ["record_id"] for column in staged.columns)
    assert staged.requires_confirmation


def test_role_collision_fallback_failure_keeps_candidates_and_requires_confirmation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def failing_role_response(_: list[PromptColumn]) -> RoleDetectionResponse:
        raise TimeoutError("timed out")

    monkeypatch.setattr(roles, "_role_response", failing_role_response)
    table = _raw_table(
        [("Order ID", "text"), ("Mã đơn hàng", "text")],
        [["A1", "A1"]],
    )

    staged = stage_table(table, staged_table_id="staged-1")

    assert all(column.detected_role is None for column in staged.columns)
    assert all(column.candidate_for == ["record_id"] for column in staged.columns)
    assert all(column.confidence == 0.96 for column in staged.columns)
    assert staged.requires_confirmation


def test_column_set_fingerprint_mapping_reuse_and_existing_table_match() -> None:
    names = ["Order ID", "Amount", "Product"]
    fingerprint = column_set_fingerprint(names)
    mapping: dict[str, dict[str, SemanticRole | None]] = {
        fingerprint: {
            "Order ID": "record_id",
            "Amount": "amount",
            "Product": "product",
        }
    }
    existing = [ExistingTable(table_id="table-1", columns=["Product", "Amount", "Order ID"])]

    assert find_confirmed_mapping(["product", "amount", "order id"], mapping) is not None
    assert find_confirmed_mapping(["Order ID", "Amount"], mapping) is None
    assert find_matching_existing_table(["Product", "Order ID", "Amount"], existing) == existing[0]
    assert find_matching_existing_table(["Product", "Order ID"], existing) is None

    staged = stage_table(
        _raw_table(
            [("Product", "text"), ("Amount", "money"), ("Order ID", "text")],
            [["Tea", 200, "A1"]],
        ),
        staged_table_id="staged-1",
        existing_mappings=mapping,
        existing_tables=existing,
    )
    assert staged.mapping_reused
    assert staged.append_to_table_id == "table-1"
    assert [column.detected_role for column in staged.columns] == [
        "product",
        "amount",
        "record_id",
    ]
    assert all(column.confidence == 1 for column in staged.columns)

    mismatch = stage_table(
        _raw_table(
            [("Order ID", "text"), ("Amount", "money")],
            [["A2", 150]],
        ),
        staged_table_id="staged-mismatch",
        existing_mappings=mapping,
    )
    assert not mismatch.mapping_reused
    assert [column.detected_role for column in mismatch.columns] == ["record_id", "amount"]


def test_table_kind_requires_full_sales_signature_and_respects_purpose_rule() -> None:
    sales_table = _raw_table(
        [("Ngày đặt", "date"), ("Thành tiền", "money")],
        [[date(2026, 11, 30), 200]],
    )
    incomplete_table = _raw_table(
        [("Ngày đặt", "date"), ("Số lượng", "number")],
        [[date(2026, 11, 30), 2]],
    )
    quantity_price_table = _raw_table(
        [
            ("Ngày đặt", "date"),
            ("Số lượng", "number"),
            ("Đơn giá", "money"),
        ],
        [[date(2026, 11, 30), 2, 100]],
    )

    staged_sales = stage_table(sales_table, staged_table_id="sales")
    staged_incomplete = stage_table(incomplete_table, staged_table_id="other")
    staged_quantity_price = stage_table(quantity_price_table, staged_table_id="quantity-price")
    staged_pending_rule = stage_table(
        sales_table,
        staged_table_id="pending",
        table_purpose_required=True,
    )
    staged_rule_sales = stage_table(
        incomplete_table,
        staged_table_id="rule-sales",
        table_purpose="sales",
    )
    staged_rule_not_sales = stage_table(
        sales_table,
        staged_table_id="rule-not-sales",
        table_purpose="not_sales",
    )

    assert staged_sales.kind == "transaction"
    assert staged_incomplete.kind == "reference"
    assert staged_quantity_price.kind == "transaction"
    assert staged_pending_rule.kind == "reference"
    assert staged_rule_sales.kind == "transaction"
    assert staged_rule_not_sales.kind == "reference"


@pytest.mark.parametrize(
    ("matched_ids", "expected_kind"),
    [
        (95, "transaction"),
        (94, "reference"),
    ],
    ids=["line-link-95-percent", "line-link-below-95-percent"],
)
def test_line_table_kind_uses_exact_record_id_overlap_threshold(
    matched_ids: int, expected_kind: str
) -> None:
    line_ids = [f"order-{index}" for index in range(100)]
    matched_order_ids = line_ids[:matched_ids]
    table = _raw_table(
        [("Order ID", "text"), ("Product", "text")],
        [[record_id, f"product-{index}"] for index, record_id in enumerate(line_ids)],
    )

    staged = stage_table(
        table,
        staged_table_id="lines",
        order_tables=[ExistingOrderTable(record_ids=matched_order_ids)],
    )

    assert staged.kind == expected_kind


def test_transaction_warnings_name_affected_metrics_without_blocking_staging() -> None:
    table = _raw_table(
        [("Order ID", "text"), ("Product", "text")],
        [["A1", "Tea"]],
    )

    staged = stage_table(
        table,
        staged_table_id="lines",
        order_tables=[ExistingOrderTable(record_ids=["A1"])],
    )

    assert staged.kind == "transaction"
    assert any("event_time" in warning and "revenue" in warning for warning in staged.warnings)
    assert any(
        "amount hoặc quantity + unit_price" in warning
        and "revenue" in warning
        and "gross_profit" in warning
        for warning in staged.warnings
    )
    assert not staged.requires_confirmation


def _no_llm(columns: list[PromptColumn]) -> RoleDetectionResponse:
    raise AssertionError(f"the LLM must not be asked about {columns}")


@pytest.mark.parametrize(
    ("header", "inferred", "role"),
    [
        ("Mã đơn", "text", "record_id"),
        ("Mã KH", "text", "customer"),
        ("Tên hàng", "text", "product"),
        ("Món", "text", "product"),
        ("Thời gian", "date", "event_time"),
        ("Ngày", "date", "event_time"),
        # Look like a role but carry none (POS exports).
        ("Phương thức thanh toán", "text", None),
        ("Mô tả sản phẩm", "text", None),
        ("Định mức tồn tối thiểu", "number", None),
        ("Giảm giá", "money", None),
        ("Khách đã trả", "number", None),
        ("Cần trả NCC", "number", None),
        ("Ngày sinh", "date", None),
        ("Số lượng quy đổi", "number", None),
    ],
)
def test_pos_headers_are_decided_by_rules(
    monkeypatch: pytest.MonkeyPatch, header: str, inferred: str, role: SemanticRole | None
) -> None:
    monkeypatch.setattr(roles, "_role_response", _no_llm)
    staged = stage_table(_raw_table([(header, inferred)], [["x"]]), staged_table_id="s")
    assert staged.columns[0].detected_role == role
    assert staged.columns[0].confidence >= 0.90


@pytest.mark.parametrize(
    ("primary", "secondary", "role"),
    [
        ("Tên hàng", "Mã hàng", "product"),
        ("Tổng sau giảm giá", "Tổng tiền hàng", "amount"),
        ("Mã KH", "Khách hàng", "customer"),
    ],
)
def test_a_primary_column_wins_without_asking(
    monkeypatch: pytest.MonkeyPatch, primary: str, secondary: str, role: SemanticRole
) -> None:
    monkeypatch.setattr(roles, "_role_response", _no_llm)
    staged = stage_table(
        _raw_table([(secondary, "text"), (primary, "text")], [["a", "b"]]), staged_table_id="s"
    )
    assert [(c.detected_role, c.candidate_for) for c in staged.columns] == [
        (None, []),
        (role, []),
    ]


def test_two_time_columns_are_left_to_the_user(monkeypatch: pytest.MonkeyPatch) -> None:
    """DESIGN.md → Screens 6: "Có 2 cột có thể là Thời điểm — hãy chọn một"."""
    monkeypatch.setattr(roles, "_role_response", _no_llm)
    staged = stage_table(
        _raw_table([("Thời gian", "date"), ("Thời gian tạo", "date")], [["d1", "d2"]]),
        staged_table_id="s",
    )
    (created,) = (c for c in staged.columns if c.name == "Thời gian tạo")
    (time,) = (c for c in staged.columns if c.name == "Thời gian")
    assert time.detected_role == "event_time"
    assert created.detected_role is None and created.candidate_for == ["event_time"]
    assert staged.requires_confirmation


def test_role_payload_marks_samples_as_untrusted() -> None:
    payload = json.loads(
        roles.role_payload([{"name": "Ghi chú", "samples": ["x" * 200, 15000, None]}])
    )
    [column] = payload["untrusted_data"]["columns"]
    assert column["name"] == "Ghi chú"
    assert column["samples"] == ["x" * 80 + "…", 15000, None]
    assert set(payload) == {"untrusted_data"}
