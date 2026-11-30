"""RefreshCatalog: build the semantic model of a workspace from its catalog (ADR-0005, ADR-0006).

After each commit (and later after rule changes and product merges) the catalog of committed
tables is turned into a `SemanticModel`:

- an **order table** has `record_id` and `event_time` but no `product`;
- a **line table** has `record_id` and `product`, and ≥ 95% of its record ids exist in one order
  table (`specs/domains.md` §4); it takes time, status, customer and channel from that order;
- any other transaction table with `event_time` is a **flat table**.

Reference tables (including tables answered "Không phải đơn bán hàng") are not sales. Workspace
rules that change what a table contributes are attached for the views and the F08 trace.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field, replace
from pathlib import PurePath
from typing import cast

from shopilot.db.connection import DuckDBConnection
from shopilot.importing.roles import column_set_fingerprint
from shopilot.importing.store import ensure_import_schema
from shopilot.semantic.model import (
    AppliedRule,
    FlatTable,
    LineTable,
    OrderTable,
    SalesSet,
    SemanticModel,
)
from shopilot.semantic.views import build_views, ident, order_amount_is_total

LINK_OVERLAP = 0.95
RELATIONSHIPS_TABLE = "meta.relationships"

GAP_OPTIONS = {
    "exclude": "Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu",
    "include": "Thu nhập của cửa hàng (phụ thu), tính vào doanh thu",
}
DUPLICATE_OPTIONS = {
    "drop": "Bị trùng, chỉ giữ một dòng",
    "keep": "Là các lần bán riêng, giữ tất cả",
}
DATE_OPTIONS = {
    "dmy": "Ngày trước, tháng sau (31/01)",
    "mdy": "Tháng trước, ngày sau (01/31)",
}
STATUS_OPTIONS = {
    "completed": "Hoàn thành",
    "cancelled": "Đã hủy",
    "returned": "Trả hàng",
    "pending": "Đang chờ",
}


@dataclass(frozen=True)
class CatalogTable:
    table_id: str
    name: str
    source_name: str
    kind: str
    physical_name: str
    columns: tuple[str, ...]
    roles: Mapping[str, str]
    fingerprint: str = ""

    def role(self, role: str) -> str | None:
        return next((column for column, value in self.roles.items() if value == role), None)

    def has(self, *roles: str) -> bool:
        return all(self.role(role) is not None for role in roles)


@dataclass(frozen=True)
class Relationship:
    from_table: str
    from_column: str
    to_table: str
    to_column: str
    overlap: float


@dataclass
class Rulebook:
    """Workspace rules by (type, key) → option, plus the file each answer came from."""

    options: dict[tuple[str, str], str] = field(default_factory=dict[tuple[str, str], str])
    files: dict[tuple[str, str], str] = field(default_factory=dict[tuple[str, str], str])


def _json(value: object) -> object:
    return json.loads(value) if isinstance(value, str) else value


def load_catalog(connection: DuckDBConnection) -> list[CatalogTable]:
    rows: list[tuple[object, ...]] = connection.execute(
        "SELECT table_id, table_name, source_name, table_kind, physical_name, columns_json, "
        "roles_json FROM meta.catalog_tables ORDER BY table_name, table_id"
    ).fetchall()
    tables: list[CatalogTable] = []
    for table_id, name, source, kind, physical, columns_json, roles_json in rows:
        columns = _json(columns_json)
        roles = _json(roles_json)
        if not isinstance(columns, list) or not isinstance(roles, dict):
            continue
        names = tuple(str(column) for column in cast(list[object], columns))
        role_map = {
            str(column): str(role)
            for column, role in cast(dict[object, object], roles).items()
            if isinstance(role, str) and str(column) in names
        }
        tables.append(
            CatalogTable(
                table_id=str(table_id),
                name=str(name),
                source_name=str(source),
                kind=str(kind),
                physical_name=str(physical),
                columns=names,
                roles=role_map,
                fingerprint=column_set_fingerprint(list(names)),
            )
        )
    return tables


def load_rulebook(connection: DuckDBConnection) -> Rulebook:
    rows: list[tuple[object, ...]] = connection.execute(
        "SELECT rule_type, rule_key, option_value, source_file_name FROM meta.workspace_rules"
    ).fetchall()
    book = Rulebook()
    for rule_type, rule_key, option, file_name in rows:
        key = (str(rule_type), str(rule_key))
        book.options[key] = str(option)
        book.files[key] = str(file_name)
    return book


def _overlap(connection: DuckDBConnection, line: CatalogTable, order: CatalogTable) -> float:
    """Share of the line table's distinct record ids that exist in the order table."""
    line_id, order_id = line.role("record_id"), order.role("record_id")
    if line_id is None or order_id is None:
        return 0.0
    line_key = f"NULLIF(trim(CAST(l.{ident(line_id)} AS VARCHAR)), '')"
    order_key = f"NULLIF(trim(CAST(o.{ident(order_id)} AS VARCHAR)), '')"
    row = connection.execute(
        f"WITH ids AS (SELECT DISTINCT {line_key} AS id FROM main.{ident(line.physical_name)} l "
        f"WHERE {line_key} IS NOT NULL), "
        f"known AS (SELECT DISTINCT {order_key} AS id FROM main.{ident(order.physical_name)} o) "
        "SELECT count(*), count(*) FILTER (WHERE id IN (SELECT id FROM known)) FROM ids"
    ).fetchone()
    if row is None or not row[0]:
        return 0.0
    return int(row[1]) / int(row[0])


def detect_relationships(
    connection: DuckDBConnection, tables: Sequence[CatalogTable]
) -> list[Relationship]:
    """Line → order links on `record_id` with ≥ 95% overlap; each line table links once."""
    orders = [
        t
        for t in tables
        if t.kind == "transaction" and t.has("record_id", "event_time") and not t.has("product")
    ]
    links: list[Relationship] = []
    for line in tables:
        if line.kind != "transaction" or not line.has("record_id", "product"):
            continue
        scored = sorted(
            ((_overlap(connection, line, order), order) for order in orders),
            key=lambda item: (-item[0], item[1].name),
        )
        if scored and scored[0][0] >= LINK_OVERLAP:
            overlap, order = scored[0]
            links.append(
                Relationship(
                    line.table_id,
                    str(line.role("record_id")),
                    order.table_id,
                    str(order.role("record_id")),
                    round(overlap, 4),
                )
            )
    return links


def _file_label(file_name: str) -> str:
    return PurePath(file_name).stem or file_name


def _rule_id(rule_type: str, rule_key: str) -> str:
    return f"{rule_type}-" + hashlib.sha256(rule_key.encode("utf-8")).hexdigest()[:12]


def _table_rules(table: CatalogTable, book: Rulebook) -> tuple[list[AppliedRule], list[int]]:
    """Rules that change what this table contributes, and the excluded order-amount gaps."""
    rules: list[AppliedRule] = []
    excluded: list[int] = []
    prefix = f"{table.fingerprint}:"
    for (rule_type, rule_key), option in sorted(book.options.items()):
        file_label = _file_label(book.files.get((rule_type, rule_key), table.name))
        rule_id = _rule_id(rule_type, rule_key)
        if rule_type == "order_amount_gap" and rule_key.startswith(prefix):
            value = rule_key[len(prefix) :]
            try:
                gap = int(float(value))
            except ValueError:
                continue
            if option == "exclude":
                excluded.append(gap)
            amount = f"{gap:,}".replace(",", ".")
            rules.append(
                AppliedRule(
                    rule_id,
                    f"Khoản {amount}đ ngoài tiền món của đơn ({file_label})",
                    GAP_OPTIONS.get(option, option),
                    ("order_amount",),
                )
            )
        elif rule_type == "duplicate_rows" and rule_key == table.fingerprint:
            rules.append(
                AppliedRule(
                    rule_id,
                    f"Dòng giống hệt nhau trong {file_label}",
                    DUPLICATE_OPTIONS.get(option, option),
                )
            )
        elif rule_type == "date_order" and rule_key.startswith(prefix):
            column = rule_key[len(prefix) :]
            if column in table.columns:
                rules.append(
                    AppliedRule(
                        rule_id,
                        f'Thứ tự ngày tháng trong cột "{column}" ({file_label})',
                        DATE_OPTIONS.get(option, option),
                        ("event_date",),
                    )
                )
        elif rule_type == "unknown_status" and table.has("status"):
            rules.append(
                AppliedRule(
                    rule_id,
                    f'Trạng thái "{rule_key}"',
                    STATUS_OPTIONS.get(option, option),
                    ("status",),
                )
            )
    return rules, excluded


def build_semantic_model(
    connection: DuckDBConnection,
    tables: Sequence[CatalogTable] | None = None,
    relationships: Sequence[Relationship] | None = None,
) -> SemanticModel:
    tables = load_catalog(connection) if tables is None else tables
    if relationships is None:
        relationships = detect_relationships(connection, tables)
    book = load_rulebook(connection)
    by_id = {table.table_id: table for table in tables}
    lines_of: dict[str, list[CatalogTable]] = {}
    linked: set[str] = set()
    for link in relationships:
        if link.from_table in by_id and link.to_table in by_id:
            lines_of.setdefault(link.to_table, []).append(by_id[link.from_table])
            linked.add(link.from_table)

    def line_table(table: CatalogTable) -> LineTable:
        rules, _excluded = _table_rules(table, book)
        return LineTable(
            table=table.physical_name,
            record_id=str(table.role("record_id")),
            product=table.role("product"),
            category=table.role("category"),
            quantity=table.role("quantity"),
            unit_price=table.role("unit_price"),
            amount=table.role("amount"),
            cost=table.role("cost"),
            rules=tuple(rules),
        )

    sales_sets: list[SalesSet] = []
    for table in tables:
        if table.kind != "transaction" or table.table_id in linked:
            continue
        rules, excluded = _table_rules(table, book)
        if table.has("record_id", "event_time") and not table.has("product"):
            sales_sets.append(
                SalesSet(
                    id=table.table_id,
                    default_channel=table.source_name,
                    orders=OrderTable(
                        table=table.physical_name,
                        record_id=str(table.role("record_id")),
                        event_time=str(table.role("event_time")),
                        amount=table.role("amount"),
                        status=table.role("status"),
                        customer=table.role("customer"),
                        channel=table.role("channel"),
                        excluded_gaps=tuple(excluded),
                        rules=tuple(rules),
                    ),
                    lines=tuple(line_table(line) for line in lines_of.get(table.table_id, [])),
                )
            )
        elif table.has("event_time"):
            record_id, amount = table.role("record_id"), table.role("amount")
            sales_sets.append(
                SalesSet(
                    id=table.table_id,
                    default_channel=table.source_name,
                    flat=FlatTable(
                        table=table.physical_name,
                        event_time=str(table.role("event_time")),
                        record_id=record_id,
                        status=table.role("status"),
                        customer=table.role("customer"),
                        channel=table.role("channel"),
                        product=table.role("product"),
                        category=table.role("category"),
                        quantity=table.role("quantity"),
                        unit_price=table.role("unit_price"),
                        amount=amount,
                        cost=table.role("cost"),
                        amount_is_order_total=bool(
                            record_id
                            and amount
                            and table.has("product")
                            and order_amount_is_total(
                                connection, table.physical_name, record_id, amount
                            )
                        ),
                        rules=tuple(rules),
                    ),
                )
            )
    return SemanticModel(
        sales_sets=tuple(sales_sets),
        table_labels={table.physical_name: table.name for table in tables},
    )


def write_relationships(connection: DuckDBConnection, links: Sequence[Relationship]) -> None:
    connection.execute("CREATE SCHEMA IF NOT EXISTS meta")
    connection.execute(
        f"CREATE TABLE IF NOT EXISTS {RELATIONSHIPS_TABLE} (from_table_id VARCHAR, "
        "from_column VARCHAR, to_table_id VARCHAR, to_column VARCHAR, overlap DOUBLE)"
    )
    connection.execute(f"DELETE FROM {RELATIONSHIPS_TABLE}")
    if links:
        connection.executemany(
            f"INSERT INTO {RELATIONSHIPS_TABLE} VALUES (?, ?, ?, ?, ?)",
            [
                (link.from_table, link.from_column, link.to_table, link.to_column, link.overlap)
                for link in links
            ],
        )


def refresh_catalog(
    connection: DuckDBConnection, product_aliases_table: str | None = None
) -> SemanticModel:
    """Detect relationships, store them and rebuild `v_orders` / `v_tx` from the catalog.

    `product_aliases_table` maps confirmed product-group names to the group name (SHP-015).
    """
    ensure_import_schema(connection)
    tables = load_catalog(connection)
    links = detect_relationships(connection, tables)
    write_relationships(connection, links)
    model = replace(
        build_semantic_model(connection, tables, links),
        product_aliases_table=product_aliases_table,
    )
    build_views(connection, model)
    return model
