"""DuckDB metadata and staged import persistence."""

import json
from collections.abc import Mapping, Sequence
from datetime import date, datetime
from decimal import Decimal
from typing import Literal, TypeGuard, cast

from pydantic import BaseModel

from shopilot.api.schemas import ImportBatch, ImportStatus
from shopilot.db.connection import DuckDBConnection
from shopilot.importing.models import RawColumn, RawTable
from shopilot.importing.roles import ExistingOrderTable, ExistingTable, SemanticRole, StagedTable

_ROLE_VALUES = frozenset(
    {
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
    }
)


class RawTablePayload(BaseModel):
    name: str
    source_file: str
    sheet_name: str | None
    columns: list[RawColumn]
    rows: list[list[object]]
    unknown_status_counts: dict[str, dict[str, int]]
    default_status: str | None

    def to_raw_table(self) -> RawTable:
        return RawTable(
            name=self.name,
            source_file=self.source_file,
            sheet_name=self.sheet_name,
            columns=self.columns,
            rows=self.rows,
            unknown_status_counts=self.unknown_status_counts,
            default_status=self.default_status,
        )


def _json_default(value: object) -> str:
    if isinstance(value, (date, datetime, Decimal)):
        return value.isoformat() if isinstance(value, (date, datetime)) else str(value)
    raise TypeError(f"Unsupported JSON value: {type(value).__name__}")


def _json_text(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, default=_json_default, separators=(",", ":"))


def _is_semantic_role(value: object) -> TypeGuard[SemanticRole]:
    return isinstance(value, str) and value in _ROLE_VALUES


def ensure_import_schema(connection: DuckDBConnection) -> None:
    connection.execute("CREATE SCHEMA IF NOT EXISTS meta")
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS meta.import_batches (
            batch_id VARCHAR PRIMARY KEY,
            status VARCHAR NOT NULL,
            created_at TIMESTAMPTZ NOT NULL,
            batch_json JSON NOT NULL,
            source_paths_json JSON NOT NULL,
            reserved_rows BIGINT NOT NULL DEFAULT 0
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS meta.staged_tables (
            staged_table_id VARCHAR PRIMARY KEY,
            batch_id VARCHAR NOT NULL,
            staged_table_json JSON NOT NULL,
            raw_table_json JSON NOT NULL
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS meta.catalog_tables (
            table_id VARCHAR PRIMARY KEY,
            table_name VARCHAR NOT NULL,
            source_name VARCHAR NOT NULL,
            table_kind VARCHAR NOT NULL,
            physical_name VARCHAR NOT NULL,
            row_count BIGINT NOT NULL,
            columns_json JSON NOT NULL,
            roles_json JSON NOT NULL
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS meta.column_mappings (
            fingerprint VARCHAR PRIMARY KEY,
            mapping_json JSON NOT NULL
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS meta.workspace_rules (
            rule_type VARCHAR NOT NULL,
            rule_key VARCHAR NOT NULL,
            option_value VARCHAR NOT NULL,
            source_batch_id VARCHAR NOT NULL,
            source_file_name VARCHAR NOT NULL,
            PRIMARY KEY (rule_type, rule_key)
        )
        """
    )


def save_batch(
    connection: DuckDBConnection,
    batch: ImportBatch,
    source_paths: Sequence[str],
    *,
    reserved_rows: int = 0,
) -> None:
    connection.execute(
        """
        INSERT INTO meta.import_batches
            (batch_id, status, created_at, batch_json, source_paths_json, reserved_rows)
        VALUES (?, ?, ?, ?::JSON, ?::JSON, ?)
        ON CONFLICT (batch_id) DO UPDATE SET
            status = excluded.status,
            batch_json = excluded.batch_json,
            source_paths_json = excluded.source_paths_json,
            reserved_rows = excluded.reserved_rows
        """,
        [
            batch.id,
            batch.status.value,
            batch.created_at,
            _json_text(batch.model_dump(mode="json", by_alias=True)),
            _json_text(list(source_paths)),
            reserved_rows,
        ],
    )


def load_batch(connection: DuckDBConnection, batch_id: str) -> ImportBatch | None:
    result = connection.execute(
        "SELECT batch_json FROM meta.import_batches WHERE batch_id = ?", [batch_id]
    ).fetchone()
    if result is None:
        return None
    payload = result[0]
    if isinstance(payload, str):
        decoded = json.loads(payload)
    else:
        decoded = payload
    if not isinstance(decoded, dict):
        raise ValueError("Invalid stored ImportBatch metadata")
    return ImportBatch.model_validate(decoded)


def load_source_paths(connection: DuckDBConnection, batch_id: str) -> list[str]:
    result = connection.execute(
        "SELECT source_paths_json FROM meta.import_batches WHERE batch_id = ?", [batch_id]
    ).fetchone()
    if result is None:
        return []
    decoded: object = json.loads(result[0]) if isinstance(result[0], str) else result[0]
    if not isinstance(decoded, list):
        raise ValueError("Invalid stored import file paths")
    decoded_paths = cast(list[object], decoded)
    paths: list[str] = []
    for item in decoded_paths:
        if not isinstance(item, str):
            raise ValueError("Invalid stored import file paths")
        paths.append(item)
    return paths


def load_reserved_rows(connection: DuckDBConnection, *, exclude_batch_id: str | None = None) -> int:
    query = """
        SELECT COALESCE(sum(reserved_rows), 0)
        FROM meta.import_batches
        WHERE status IN (?, ?, ?)
    """
    parameters: list[object] = [
        ImportStatus.processing.value,
        ImportStatus.needs_confirmation.value,
        ImportStatus.committing.value,
    ]
    if exclude_batch_id is not None:
        query += " AND batch_id <> ?"
        parameters.append(exclude_batch_id)
    result = connection.execute(query, parameters).fetchone()
    return 0 if result is None else int(result[0])


def load_committed_rows(connection: DuckDBConnection) -> int:
    result = connection.execute(
        "SELECT COALESCE(sum(row_count), 0) FROM meta.catalog_tables"
    ).fetchone()
    if result is not None and int(result[0]) > 0:
        return int(result[0])
    table_names = connection.execute(
        """
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'main' AND table_type = 'BASE TABLE'
          AND starts_with(table_name, 't_')
        """
    ).fetchall()
    total = 0
    for (name,) in table_names:
        escaped_name = str(name).replace('"', '""')
        row = connection.execute(f'SELECT count(*) FROM "{escaped_name}"').fetchone()
        if row is not None:
            total += int(row[0])
    return total


def load_staged_tables(
    connection: DuckDBConnection, batch_id: str
) -> list[tuple[StagedTable, RawTable]]:
    rows = connection.execute(
        """
        SELECT staged_table_json, raw_table_json FROM meta.staged_tables
        WHERE batch_id = ? ORDER BY staged_table_id
        """,
        [batch_id],
    ).fetchall()
    staged: list[tuple[StagedTable, RawTable]] = []
    for staged_json, raw_json in rows:
        staged_payload = json.loads(staged_json) if isinstance(staged_json, str) else staged_json
        raw_payload = json.loads(raw_json) if isinstance(raw_json, str) else raw_json
        staged.append(
            (
                StagedTable.model_validate(staged_payload),
                RawTablePayload.model_validate(raw_payload).to_raw_table(),
            )
        )
    return staged


def replace_staged_tables(
    connection: DuckDBConnection,
    batch_id: str,
    tables: Sequence[tuple[StagedTable, RawTable]],
) -> None:
    connection.execute("DELETE FROM meta.staged_tables WHERE batch_id = ?", [batch_id])
    for staged, raw in tables:
        raw_payload: dict[str, object] = {
            "name": raw.name,
            "source_file": raw.source_file,
            "sheet_name": raw.sheet_name,
            "columns": [
                {"original_name": column.original_name, "inferred_type": column.inferred_type}
                for column in raw.columns
            ],
            "rows": raw.rows,
            "unknown_status_counts": raw.unknown_status_counts,
            "default_status": raw.default_status,
        }
        connection.execute(
            """
            INSERT INTO meta.staged_tables
                (staged_table_id, batch_id, staged_table_json, raw_table_json)
            VALUES (?, ?, ?::JSON, ?::JSON)
            """,
            [
                staged.staged_table_id,
                batch_id,
                _json_text(staged.model_dump(mode="json", by_alias=True)),
                _json_text(raw_payload),
            ],
        )


def load_mappings(connection: DuckDBConnection) -> dict[str, Mapping[str, SemanticRole | None]]:
    rows: list[tuple[object, object]] = connection.execute(
        "SELECT fingerprint, mapping_json FROM meta.column_mappings"
    ).fetchall()
    mappings: dict[str, Mapping[str, SemanticRole | None]] = {}
    for fingerprint, mapping_json in rows:
        mapping: object = (
            json.loads(mapping_json) if isinstance(mapping_json, str) else mapping_json
        )
        if not isinstance(mapping, dict):
            continue
        typed_mapping: dict[str, SemanticRole | None] = {}
        valid = True
        mapping_items = cast(Mapping[object, object], mapping)
        for name, role in mapping_items.items():
            if not isinstance(name, str) or not (role is None or _is_semantic_role(role)):
                valid = False
                break
            typed_mapping[name] = role
        if valid:
            mappings[str(fingerprint)] = typed_mapping
    return mappings


def load_existing_tables(connection: DuckDBConnection) -> list[ExistingTable]:
    rows: list[tuple[object, object]] = connection.execute(
        "SELECT table_id, columns_json FROM meta.catalog_tables"
    ).fetchall()
    tables: list[ExistingTable] = []
    for table_id, columns_json in rows:
        columns: object = (
            json.loads(columns_json) if isinstance(columns_json, str) else columns_json
        )
        if not isinstance(columns, list):
            continue
        column_names: list[str] = []
        column_values = cast(list[object], columns)
        if not all(isinstance(name, str) for name in column_values):
            continue
        for name in column_values:
            if isinstance(name, str):
                column_names.append(name)
        tables.append(ExistingTable(table_id=str(table_id), columns=column_names))
    return tables


def load_order_tables(connection: DuckDBConnection) -> list[ExistingOrderTable]:
    table_rows: list[tuple[object, object, object]] = connection.execute(
        "SELECT table_id, physical_name, roles_json FROM meta.catalog_tables"
    ).fetchall()
    tables: list[ExistingOrderTable] = []
    for table_id, physical_name, roles_json in table_rows:
        roles: object = json.loads(roles_json) if isinstance(roles_json, str) else roles_json
        if not isinstance(roles, dict):
            continue
        role_mapping = cast(Mapping[object, object], roles)
        string_roles: dict[str, str] = {}
        for column_name, role in role_mapping.items():
            if isinstance(column_name, str) and isinstance(role, str):
                string_roles[column_name] = role
        record_column = next(
            (column_name for column_name, role in string_roles.items() if role == "record_id"),
            None,
        )
        if record_column is None or "product" in string_roles.values():
            continue
        escaped_table = str(physical_name).replace('"', '""')
        escaped_column = record_column.replace('"', '""')
        values = connection.execute(f'SELECT "{escaped_column}" FROM "{escaped_table}"').fetchall()
        tables.append(
            ExistingOrderTable(record_ids=[row[0] for row in values], table_id=str(table_id))
        )
    return tables


def load_table_purpose(
    connection: DuckDBConnection, fingerprint: str
) -> Literal["sales", "not_sales"] | None:
    result = connection.execute(
        """
        SELECT option_value FROM meta.workspace_rules
        WHERE rule_type = 'table_purpose' AND rule_key = ?
        """,
        [fingerprint],
    ).fetchone()
    if result is None or result[0] not in {"sales", "not_sales"}:
        return None
    return result[0]


def load_workspace_rules(connection: DuckDBConnection) -> dict[tuple[str, str], str]:
    rows: list[tuple[object, object, object]] = connection.execute(
        "SELECT rule_type, rule_key, option_value FROM meta.workspace_rules"
    ).fetchall()
    rules: dict[tuple[str, str], str] = {}
    for rule_type, rule_key, option_value in rows:
        if all(isinstance(value, str) for value in (rule_type, rule_key, option_value)):
            rules[(str(rule_type), str(rule_key))] = str(option_value)
    return rules


def save_workspace_rule(
    connection: DuckDBConnection,
    rule_type: str,
    rule_key: str,
    option: str,
    batch_id: str,
    source_file_name: str,
) -> None:
    connection.execute(
        """
        INSERT INTO meta.workspace_rules
            (rule_type, rule_key, option_value, source_batch_id, source_file_name)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (rule_type, rule_key) DO UPDATE SET
            option_value = excluded.option_value,
            source_batch_id = excluded.source_batch_id,
            source_file_name = excluded.source_file_name
        """,
        [rule_type, rule_key, option, batch_id, source_file_name],
    )


def save_table_purpose(
    connection: DuckDBConnection,
    fingerprint: str,
    option: Literal["sales", "not_sales"],
    batch_id: str,
    source_file_name: str,
) -> None:
    save_workspace_rule(
        connection, "table_purpose", fingerprint, option, batch_id, source_file_name
    )


def save_confirmed_mapping(
    connection: DuckDBConnection, fingerprint: str, mapping: Mapping[str, SemanticRole | None]
) -> None:
    connection.execute(
        """
        INSERT INTO meta.column_mappings (fingerprint, mapping_json)
        VALUES (?, ?::JSON)
        ON CONFLICT (fingerprint) DO UPDATE SET mapping_json = excluded.mapping_json
        """,
        [fingerprint, _json_text(dict(mapping))],
    )


def status_value(connection: DuckDBConnection, batch_id: str) -> str | None:
    result = connection.execute(
        "SELECT status FROM meta.import_batches WHERE batch_id = ?", [batch_id]
    ).fetchone()
    return None if result is None else str(result[0])
