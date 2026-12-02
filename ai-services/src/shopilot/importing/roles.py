"""Detect semantic column roles and build contract-shaped staged table metadata."""

from __future__ import annotations

import hashlib
import json
import logging
import re
import unicodedata
from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Literal, TypedDict

from pydantic import BaseModel, ConfigDict, Field

from shopilot.config import get_settings
from shopilot.importing.models import RawTable
from shopilot.llm.client import LLMError, OpenAIStructuredLLM
from shopilot.llm.prompts import load_prompt
from shopilot.observability.logs import log_event
from shopilot.qa.guards import untrusted
from shopilot.semantic.metrics import METRICS

SemanticRole = Literal[
    "record_id",
    "event_time",
    "amount",
    "quantity",
    "unit_price",
    "product",
    "category",
    "customer",
    "channel",
    "status",
    "cost",
]
DataType = Literal["text", "integer", "decimal", "money", "date", "datetime", "boolean"]
TableKind = Literal["transaction", "reference"]
DataValue = str | int | float | bool | None


class PromptColumn(TypedDict):
    name: str
    samples: list[DataValue]


SEMANTIC_ROLES: tuple[SemanticRole, ...] = (
    "record_id",
    "event_time",
    "amount",
    "quantity",
    "unit_price",
    "product",
    "category",
    "customer",
    "channel",
    "status",
    "cost",
)
CONFIDENCE_THRESHOLD = 0.90
_MONEY_ROLES: frozenset[SemanticRole] = frozenset({"amount", "unit_price", "cost"})
_REVENUE_METRICS = ("revenue", "aov", "gross_profit")

logger = logging.getLogger(__name__)


def _normalize_name(name: str) -> str:
    without_diacritics = unicodedata.normalize("NFKD", name.replace("đ", "d").replace("Đ", "D"))
    ascii_name = without_diacritics.encode("ascii", "ignore").decode("ascii").casefold()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", ascii_name).split())


class StagedColumn(BaseModel):
    """Column metadata matching the OpenAPI StagedColumn schema."""

    model_config = ConfigDict(populate_by_name=True)

    name: str
    data_type: DataType = Field(alias="dataType")
    samples: list[DataValue] = Field(max_length=5)
    detected_role: SemanticRole | None = Field(alias="detectedRole")
    confidence: float = Field(ge=0, le=1)
    candidate_for: list[SemanticRole] = Field(alias="candidateFor")


class StagedTable(BaseModel):
    """Staged metadata matching the OpenAPI StagedTable schema."""

    model_config = ConfigDict(populate_by_name=True)

    staged_table_id: str = Field(alias="stagedTableId")
    file_name: str = Field(alias="fileName")
    sheet_name: str | None = Field(alias="sheetName")
    name: str
    kind: TableKind
    append_to_table_id: str | None = Field(default=None, alias="appendToTableId")
    mapping_reused: bool = Field(alias="mappingReused")
    requires_confirmation: bool = Field(alias="requiresConfirmation")
    columns: list[StagedColumn]
    warnings: list[str]


class RoleSuggestion(BaseModel):
    """Validated structured output for one LLM-classified column."""

    model_config = ConfigDict(extra="forbid", strict=True)

    name: str
    role: SemanticRole | None
    confidence: float = Field(ge=0, le=1)
    candidate_for: list[SemanticRole] = Field(alias="candidateFor")


class RoleDetectionResponse(BaseModel):
    """Validated structured output for a role-detection request."""

    model_config = ConfigDict(extra="forbid", strict=True, populate_by_name=True)

    columns: list[RoleSuggestion]


@dataclass(frozen=True)
class ExistingTable:
    table_id: str
    columns: Sequence[str]


@dataclass(frozen=True)
class ExistingOrderTable:
    """Order-table record IDs supplied by the caller for exact relationship matching."""

    record_ids: Sequence[object]
    table_id: str | None = None


@dataclass
class _ColumnDetection:
    role: SemanticRole | None
    confidence: float
    candidate_for: set[SemanticRole]
    collision: bool = False
    secondary: bool = False


_ROLE_ALIASES: dict[SemanticRole, tuple[str, ...]] = {
    "record_id": (
        "mã đơn hàng",
        "mã hóa đơn",
        "mã đơn",
        "số hóa đơn",
        "số hđ",
        "order id",
        "order number",
        "invoice id",
        "transaction id",
        "record id",
    ),
    "event_time": (
        "ngày đặt",
        "ngày bán",
        "ngày tạo",
        "thời gian tạo",
        "ngày giao dịch",
        "thời gian",
        "order date",
        "created at",
        "created date",
        "event time",
        "timestamp",
        "datetime",
        "date",
        "ngày",
    ),
    "amount": (
        "tổng thanh toán",
        "tổng sau giảm giá",
        "tổng tiền hàng",
        "thành tiền",
        "doanh thu",
        "line amount",
        "order total",
        "total amount",
        "grand total",
        "subtotal",
        "amount",
        "total",
    ),
    "quantity": ("số lượng", "quantity", "qty", "sl"),
    "unit_price": (
        "đơn giá",
        "giá bán",
        "unit price",
        "price per unit",
        "selling price",
        "price",
    ),
    "product": (
        "tên sản phẩm",
        "tên sp",
        "tên hàng",
        "tên món",
        "món",
        "mã hàng",
        "product name",
        "product",
        "sku",
        "item name",
        "item",
    ),
    "category": ("danh mục", "loại hàng", "product category", "category"),
    "customer": (
        "mã khách hàng",
        "mã kh",
        "tên khách hàng",
        "khách hàng",
        "số điện thoại",
        "sđt",
        "customer name",
        "customer id",
        "customer",
        "phone",
    ),
    "channel": ("kênh bán", "kênh", "sàn", "sales channel", "channel", "source"),
    "status": ("trạng thái đơn", "trạng thái", "order status", "status"),
    "cost": ("giá vốn", "giá nhập", "giá mua", "unit cost", "cost price", "cost"),
}
# Aliases of a role that are second choice: when a primary alias of the same role is in the
# table, the secondary column gets no role (codes vs. names, totals before discount, ids vs.
# names). Time columns are not resolved this way: the user chooses (DESIGN.md → Screens 6).
_SECONDARY_ALIASES: dict[SemanticRole, tuple[str, ...]] = {
    "event_time": ("ngày tạo", "thời gian tạo", "created at", "created date"),
    "amount": ("tổng tiền hàng", "subtotal"),
    "product": ("mã hàng", "sku"),
    "customer": ("tên khách hàng", "khách hàng", "customer name", "số điện thoại", "sđt", "phone"),
}
# Columns that carry none of the roles even though they look like one (payment method is not a
# sales channel, a discount or a paid-so-far amount is not the order amount, stock is not a
# quantity sold...). They are not sent to the LLM.
_NO_ROLE_NAMES: tuple[str, ...] = (
    "phương thức thanh toán",
    "hình thức thanh toán",
    "payment method",
    "ghi chú",
    "note",
    "mô tả",
    "description",
    "hình ảnh",
    "image",
    "barcode",
    "liên quan",
    "định mức",
    "tồn",
    "ngày sinh",
    "email",
    "mã số thuế",
    "cmnd",
    "cccd",
    "người tạo",
    "vị trí",
    "thương hiệu",
    "tổng điểm",
    "điểm tích lũy",
    "stt",
    "đơn vị tính",
    "đvt",
    "quy đổi",
    "số lượng quy đổi",
    "giảm giá",
    "khách đã trả",
    "ncc",
    "nhà cung cấp",
    "tên công ty",
    "thuộc tính",
    "bảo hành",
    "trọng lượng",
    "đang kinh doanh",
    "được bán trực tiếp",
)
_GENERIC_TIME_NAMES = frozenset({"thoi gian", "ngay", "date"})
_NORMALIZED_ALIASES: dict[SemanticRole, tuple[str, ...]] = {
    role: tuple(_normalize_name(alias) for alias in aliases)
    for role, aliases in _ROLE_ALIASES.items()
}


_NORMALIZED_SECONDARY: dict[SemanticRole, frozenset[str]] = {
    role: frozenset(_normalize_name(alias) for alias in aliases)
    for role, aliases in _SECONDARY_ALIASES.items()
}
_NORMALIZED_NO_ROLE: tuple[str, ...] = tuple(_normalize_name(name) for name in _NO_ROLE_NAMES)
PRIMARY_CONFIDENCE = 0.96
SECONDARY_CONFIDENCE = 0.92


def _canonical_column_set(columns: Sequence[str]) -> list[str]:
    return sorted(unicodedata.normalize("NFC", column).strip().casefold() for column in columns)


def column_set_fingerprint(columns: Sequence[str]) -> str:
    """Return a stable, order-independent SHA-256 fingerprint for a column set."""
    canonical = json.dumps(
        _canonical_column_set(columns), ensure_ascii=False, separators=(",", ":")
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def find_confirmed_mapping(
    columns: Sequence[str],
    mappings: Mapping[str, Mapping[str, SemanticRole | None]],
) -> Mapping[str, SemanticRole | None] | None:
    """Return only a mapping whose fingerprint and normalized column names both match."""
    mapping = mappings.get(column_set_fingerprint(columns))
    if mapping is None:
        return None
    expected_names = _canonical_column_set(columns)
    mapping_names = _canonical_column_set(list(mapping))
    if expected_names != mapping_names:
        return None
    return mapping


def find_matching_existing_table(
    columns: Sequence[str], existing_tables: Sequence[ExistingTable]
) -> ExistingTable | None:
    """Find an existing table with an identical column set."""
    fingerprint = column_set_fingerprint(columns)
    return next(
        (
            table
            for table in existing_tables
            if column_set_fingerprint(table.columns) == fingerprint
        ),
        None,
    )


def _to_contract_value(value: object) -> DataValue:
    if value is None or isinstance(value, (str, bool, int, float)):
        return value
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    return str(value)


def _column_samples(table: RawTable, column_index: int) -> list[DataValue]:
    samples: list[DataValue] = []
    for row in table.rows:
        if column_index >= len(row):
            continue
        value = row[column_index]
        if value is None or value == "":
            continue
        samples.append(_to_contract_value(value))
        if len(samples) == 5:
            break
    return samples


def map_data_type(inferred_type: str, values: Sequence[object]) -> DataType:
    """Map the SHP-005 inferred type without modifying its normalized cell values."""
    if inferred_type == "money":
        return "money"
    if inferred_type == "date":
        return "datetime" if any(isinstance(value, datetime) for value in values) else "date"
    if inferred_type == "number":
        return (
            "integer"
            if all(
                isinstance(value, int) and not isinstance(value, bool)
                for value in values
                if value is not None and value != ""
            )
            else "decimal"
        )
    if inferred_type == "boolean":
        return "boolean"
    if inferred_type in {"status", "text"}:
        return "text"
    raise ValueError(f"Unsupported SHP-005 inferred type: {inferred_type}")


def _value_at(table: RawTable, column_index: int) -> list[object]:
    return [row[column_index] for row in table.rows if column_index < len(row)]


def _header_matches(normalized_name: str, alias: str) -> bool:
    return f" {alias} " in f" {normalized_name} "


def _rule_detection(column_name: str, inferred_type: str) -> _ColumnDetection:
    normalized_name = _normalize_name(column_name)
    if normalized_name in _GENERIC_TIME_NAMES and inferred_type == "date":
        return _ColumnDetection("event_time", PRIMARY_CONFIDENCE, set())
    alias_matches: list[tuple[int, SemanticRole, str]] = []
    for role, aliases in _NORMALIZED_ALIASES.items():
        for alias in aliases:
            if alias and _header_matches(normalized_name, alias):
                alias_matches.append((len(alias), role, alias))
    # A no-role phrase wins unless a longer role alias matches ("Tổng sau giảm giá" is the
    # amount although it contains "giảm giá"; "Ngày sinh" is no time although it has "ngày").
    longest_alias = max((match[0] for match in alias_matches), default=0)
    if any(
        _header_matches(normalized_name, name) and len(name) >= longest_alias
        for name in _NORMALIZED_NO_ROLE
    ):
        return _ColumnDetection(None, 0.95, set())

    if alias_matches:
        longest = max(match[0] for match in alias_matches)
        roles: set[SemanticRole] = {role for length, role, _ in alias_matches if length == longest}
        matched_aliases = {alias for length, _, alias in alias_matches if length == longest}
        if "event_time" in roles and matched_aliases.intersection({"date", "ngay", "thoi gian"}):
            return _ColumnDetection(None, 0.65, {"event_time"})
        if matched_aliases.intersection({"price", "total", "source"}):
            possible_roles: set[SemanticRole] = set(roles)
            if "price" in matched_aliases:
                possible_roles.update(_MONEY_ROLES)
            if "total" in matched_aliases:
                possible_roles.add("amount")
            return _ColumnDetection(None, 0.75, possible_roles)
        confidence = PRIMARY_CONFIDENCE if longest > 4 else 0.90
        if len(roles) == 1:
            role = next(iter(roles))
            secondary = bool(matched_aliases & _NORMALIZED_SECONDARY.get(role, frozenset()))
            if secondary:
                confidence = SECONDARY_CONFIDENCE
            return _ColumnDetection(role, confidence, set(), secondary=secondary)
        return _ColumnDetection(None, 0.65, roles)

    if inferred_type == "status":
        return _ColumnDetection("status", 0.96, set())
    if inferred_type == "date":
        return _ColumnDetection(None, 0.55, {"event_time"})
    if inferred_type == "money":
        return _ColumnDetection(None, 0.45, set(_MONEY_ROLES))
    if inferred_type == "number":
        return _ColumnDetection(None, 0.35, {"quantity"})
    return _ColumnDetection(None, 0.0, set())


def role_payload(columns: list[PromptColumn]) -> str:
    """Model input: names and samples come from the user's file, so they go under `untrusted_data`
    and are cut to a length that cannot carry a long instruction (specs/domains.md §11)."""
    marked = [
        {
            "name": untrusted(column["name"]),
            "samples": [
                untrusted(value) if isinstance(value, str) else value for value in column["samples"]
            ],
        }
        for column in columns
    ]
    return json.dumps(
        {"untrusted_data": {"columns": marked}},
        ensure_ascii=False,
        separators=(",", ":"),
        default=str,
    )


def _role_response(columns: list[PromptColumn]) -> RoleDetectionResponse:
    prompt = load_prompt("column-role-detection-v2")
    payload = role_payload(columns)
    client = OpenAIStructuredLLM(get_settings())
    return client.structured(
        tier="fast",
        schema=RoleDetectionResponse,
        instructions=prompt,
        input=payload,
        purpose="column_role_detection",
    )


def _apply_llm_fallback(
    table: RawTable,
    detections: list[_ColumnDetection],
    samples: list[list[DataValue]],
) -> None:
    role_columns: dict[SemanticRole, list[int]] = defaultdict(list)
    for index, detection in enumerate(detections):
        if detection.role is not None:
            role_columns[detection.role].append(index)

    # Several confident columns for one role are left to the user (collision), not to the LLM.
    uncertain = [
        index
        for index, detection in enumerate(detections)
        if detection.confidence < CONFIDENCE_THRESHOLD
    ]
    name_counts: dict[str, int] = defaultdict(int)
    for index in uncertain:
        name_counts[table.columns[index].original_name] += 1
    eligible = [
        index for index in uncertain if name_counts[table.columns[index].original_name] == 1
    ]
    if not eligible:
        return

    request_columns: list[PromptColumn] = [
        {"name": table.columns[index].original_name, "samples": samples[index][:5]}
        for index in eligible
    ]
    try:
        response = _role_response(request_columns)
        suggestions: dict[str, RoleSuggestion] = {}
        requested_names = {column["name"] for column in request_columns}
        if len(response.columns) != len(requested_names):
            raise ValueError("LLM returned an incomplete column set")
        for suggestion in response.columns:
            if suggestion.name not in requested_names or suggestion.name in suggestions:
                raise ValueError("LLM returned an unexpected or duplicate column")
            suggestions[suggestion.name] = suggestion
        if set(suggestions) != requested_names:
            raise ValueError("LLM returned an incomplete column set")
    except (
        LLMError,
        ValueError,
        TimeoutError,
    ) as error:
        log_event(
            logger,
            "error",
            level=logging.WARNING,
            message="Column role fallback failed",
            error_type=type(error).__name__,
        )
        for index in eligible:
            detection = detections[index]
            if detection.role is not None:
                detection.candidate_for.add(detection.role)
            detection.role = None
        return

    for index in eligible:
        detection = detections[index]
        suggestion = suggestions[table.columns[index].original_name]
        detection.role = suggestion.role if suggestion.confidence >= CONFIDENCE_THRESHOLD else None
        detection.confidence = suggestion.confidence
        detection.candidate_for.update(suggestion.candidate_for)
        if suggestion.confidence < CONFIDENCE_THRESHOLD and suggestion.role is not None:
            detection.candidate_for.add(suggestion.role)
        if detection.role is not None:
            detection.candidate_for.discard(detection.role)


def _prefer_primary(detections: list[_ColumnDetection]) -> None:
    """A secondary column (e.g. "Mã hàng", "Tổng tiền hàng") gets no role when a primary column
    of the same role is in the table; time columns are left to the user."""
    for role in _SECONDARY_ALIASES:
        if role == "event_time":
            continue
        assigned = [d for d in detections if d.role == role]
        if any(not d.secondary for d in assigned):
            for detection in assigned:
                if detection.secondary:
                    detection.role = None
                    detection.confidence = 0.95
                    detection.candidate_for.discard(role)


def _mark_collisions(detections: list[_ColumnDetection]) -> bool:
    candidates_by_role: dict[SemanticRole, list[int]] = defaultdict(list)
    for index, detection in enumerate(detections):
        possible_roles = set(detection.candidate_for)
        if detection.role is not None:
            possible_roles.add(detection.role)
        for role in possible_roles:
            candidates_by_role[role].append(index)

    collision = False
    for role, column_indexes in candidates_by_role.items():
        if len(column_indexes) < 2:
            continue
        collision = True
        assigned = [index for index in column_indexes if detections[index].role == role]
        winner: int | None = None
        if assigned:
            highest = max(detections[index].confidence for index in assigned)
            winners = [index for index in assigned if detections[index].confidence == highest]
            if len(winners) == 1:
                winner = winners[0]
        for index in column_indexes:
            detection = detections[index]
            detection.collision = True
            if index != winner:
                if detection.role == role:
                    detection.role = None
                detection.candidate_for.add(role)
            else:
                detection.candidate_for.discard(role)
    return collision


def _mapping_roles(
    columns: Sequence[str], mapping: Mapping[str, SemanticRole | None]
) -> list[SemanticRole | None]:
    normalized_mapping: dict[str, SemanticRole | None] = {
        unicodedata.normalize("NFC", name).strip().casefold(): role
        for name, role in mapping.items()
    }
    if len(normalized_mapping) != len(mapping):
        raise ValueError("Confirmed mapping contains duplicate normalized column names")
    return [
        normalized_mapping[unicodedata.normalize("NFC", name).strip().casefold()]
        for name in columns
    ]


def _canonical_record_id(value: object) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _line_links_to_order(
    table: RawTable,
    record_id_index: int,
    order_tables: Sequence[ExistingOrderTable],
) -> bool:
    record_ids = [
        _canonical_record_id(row[record_id_index])
        for row in table.rows
        if record_id_index < len(row)
    ]
    line_ids = [record_id for record_id in record_ids if record_id is not None]
    if not line_ids:
        return False
    for order_table in order_tables:
        order_ids = {
            record_id
            for value in order_table.record_ids
            if (record_id := _canonical_record_id(value)) is not None
        }
        if (
            order_ids
            and sum(record_id in order_ids for record_id in line_ids) / len(line_ids) >= 0.95
        ):
            return True
    return False


def _table_kind(
    table: RawTable,
    columns: list[StagedColumn],
    *,
    table_purpose_required: bool,
    table_purpose: Literal["sales", "not_sales"] | None,
    order_tables: Sequence[ExistingOrderTable],
) -> TableKind:
    if table_purpose is not None:
        return "transaction" if table_purpose == "sales" else "reference"
    if table_purpose_required:
        return "reference"

    roles = {column.detected_role for column in columns}
    if "event_time" in roles and ("amount" in roles or {"quantity", "unit_price"}.issubset(roles)):
        return "transaction"

    record_id_columns = [
        (index, column)
        for index, column in enumerate(columns)
        if column.detected_role == "record_id"
    ]
    has_product = any(column.detected_role == "product" for column in columns)
    if has_product:
        for index, _column in record_id_columns:
            if _line_links_to_order(table, index, order_tables):
                return "transaction"
    return "reference"


def _warnings(kind: TableKind, columns: list[StagedColumn]) -> list[str]:
    if kind != "transaction":
        return []
    roles = {column.detected_role for column in columns}
    warnings: list[str] = []
    if "event_time" not in roles:
        affected = ", ".join(f"{metric.label} ({metric.code})" for metric in METRICS.values())
        warnings.append(
            "Thiếu cột thời gian giao dịch (event_time); chưa thể tính các chỉ số theo thời gian: "
            f"{affected}."
        )
    revenue_capable = "amount" in roles or {"quantity", "unit_price"}.issubset(roles)
    if not revenue_capable:
        affected = ", ".join(f"{METRICS[code].label} ({code})" for code in _REVENUE_METRICS)
        warnings.append(
            "Thiếu cột tiền có thể dùng để tính doanh thu (amount hoặc quantity + unit_price); "
            f"chưa thể tính: {affected}."
        )
    return warnings


def classify_staged_table(
    table: RawTable,
    staged: StagedTable,
    *,
    table_purpose_required: bool = False,
    table_purpose: Literal["sales", "not_sales"] | None = None,
    order_tables: Sequence[ExistingOrderTable] = (),
) -> StagedTable:
    """Recompute classification from staged roles and workspace relationship context."""
    kind = _table_kind(
        table,
        staged.columns,
        table_purpose_required=table_purpose_required,
        table_purpose=table_purpose,
        order_tables=order_tables,
    )
    requires_confirmation = (table_purpose_required and table_purpose is None) or any(
        column.confidence < CONFIDENCE_THRESHOLD or column.candidate_for
        for column in staged.columns
    )
    return staged.model_copy(
        update={
            "kind": kind,
            "requires_confirmation": requires_confirmation,
            "warnings": _warnings(kind, staged.columns),
        }
    )


def stage_table(
    table: RawTable,
    *,
    staged_table_id: str,
    existing_mappings: Mapping[str, Mapping[str, SemanticRole | None]] | None = None,
    existing_tables: Sequence[ExistingTable] = (),
    order_tables: Sequence[ExistingOrderTable] = (),
    table_purpose_required: bool = False,
    table_purpose: Literal["sales", "not_sales"] | None = None,
) -> StagedTable:
    """Detect roles and stage contract-shaped metadata without persisting user data."""
    names = [column.original_name for column in table.columns]
    mapping = find_confirmed_mapping(names, existing_mappings or {})
    mapped_roles = _mapping_roles(names, mapping) if mapping is not None else None
    samples = [_column_samples(table, index) for index in range(len(table.columns))]
    if mapped_roles is not None:
        detections = [_ColumnDetection(role, 1.0, set()) for role in mapped_roles]
    else:
        detections = [
            _rule_detection(column.original_name, column.inferred_type) for column in table.columns
        ]

    if mapped_roles is None:
        _prefer_primary(detections)
        _apply_llm_fallback(table, detections, samples)

    collision = _mark_collisions(detections)
    staged_columns = [
        StagedColumn(
            name=column.original_name,
            dataType=map_data_type(column.inferred_type, _value_at(table, index)),
            samples=samples[index],
            detectedRole=detection.role,
            confidence=detection.confidence,
            candidateFor=sorted(
                detection.candidate_for,
                key=SEMANTIC_ROLES.index,
            ),
        )
        for index, (column, detection) in enumerate(zip(table.columns, detections, strict=True))
    ]
    existing_table = find_matching_existing_table(names, existing_tables)

    staged = StagedTable(
        stagedTableId=staged_table_id,
        fileName=table.source_file,
        sheetName=table.sheet_name,
        name=table.name,
        kind="reference",
        appendToTableId=None if existing_table is None else existing_table.table_id,
        mappingReused=mapping is not None,
        requiresConfirmation=collision,
        columns=staged_columns,
        warnings=[],
    )
    return classify_staged_table(
        table,
        staged,
        table_purpose_required=table_purpose_required,
        table_purpose=table_purpose,
        order_tables=order_tables,
    )
