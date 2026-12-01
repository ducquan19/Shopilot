"""The workspace rulebook as the user sees and edits it (F06 "Quy tắc dữ liệu").

Rules are stored by import confirmation in `meta.workspace_rules` (type, key, option, batch, file).
This module lists them as contract `WorkspaceRule`s and changes or deletes them (`RulesChanged`).
"""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any, Literal, cast
from zoneinfo import ZoneInfo

from shopilot.catalog.semantic import load_catalog
from shopilot.db.connection import DuckDBConnection
from shopilot.importing.store import ensure_import_schema
from shopilot.rules.templates import (
    APPLIES_TO,
    OPTIONS,
    RuleType,
    parse_rule_type,
    rule_id,
    subject,
)

CHANGES_TABLE = "meta.rule_changes"
TIMEZONE = ZoneInfo("Asia/Ho_Chi_Minh")
UpdateResult = Literal["updated", "not_found", "invalid_option"]


def _ensure(connection: DuckDBConnection) -> None:
    ensure_import_schema(connection)
    # Timestamps as ISO text (reading TIMESTAMPTZ would need pytz).
    connection.execute(
        f"CREATE TABLE IF NOT EXISTS {CHANGES_TABLE} (rule_type VARCHAR NOT NULL, "
        "rule_key VARCHAR NOT NULL, updated_at VARCHAR NOT NULL, PRIMARY KEY (rule_type, rule_key))"
    )


def _batch_times(connection: DuckDBConnection) -> dict[str, str]:
    times: dict[str, str] = {}
    for batch_id, batch_json in connection.execute(
        "SELECT batch_id, batch_json FROM meta.import_batches"
    ).fetchall():
        batch = json.loads(batch_json) if isinstance(batch_json, str) else batch_json
        fields = cast(dict[str, object], batch) if isinstance(batch, dict) else {}
        created = fields.get("createdAt")
        if isinstance(created, str):
            times[str(batch_id)] = created
    return times


def _rows(connection: DuckDBConnection) -> list[tuple[RuleType, str, str, str, str]]:
    rows: list[tuple[RuleType, str, str, str, str]] = []
    for rule_type, rule_key, option, batch_id, file_name in connection.execute(
        "SELECT rule_type, rule_key, option_value, source_batch_id, source_file_name "
        "FROM meta.workspace_rules"
    ).fetchall():
        parsed = parse_rule_type(rule_type)
        if parsed is not None:
            rows.append((parsed, str(rule_key), str(option), str(batch_id), str(file_name)))
    return rows


def list_rules(connection: DuckDBConnection) -> list[dict[str, Any]]:
    """Contract `WorkspaceRule[]`, newest first."""
    _ensure(connection)
    created_at = _batch_times(connection)
    updated_at = {
        (str(t), str(k)): str(u)
        for t, k, u in connection.execute(
            f"SELECT rule_type, rule_key, updated_at FROM {CHANGES_TABLE}"
        ).fetchall()
    }
    fallback = datetime.now(TIMEZONE).isoformat()
    rules = [
        {
            "id": rule_id(rule_type, rule_key),
            "type": rule_type,
            "subject": subject(rule_type, rule_key, file_name),
            "option": option,
            "options": [{"value": v, "label": label} for v, label in OPTIONS[rule_type]],
            "appliesTo": APPLIES_TO[rule_type],
            "createdAt": created_at.get(batch_id, fallback),
            "updatedAt": updated_at.get((rule_type, rule_key)),
            "sourceFileName": file_name or None,
        }
        for rule_type, rule_key, option, batch_id, file_name in _rows(connection)
    ]
    return sorted(rules, key=lambda rule: (str(rule["createdAt"]), str(rule["id"])), reverse=True)


def _find(connection: DuckDBConnection, wanted: str) -> tuple[RuleType, str] | None:
    return next(((t, k) for t, k, _o, _b, _f in _rows(connection) if rule_id(t, k) == wanted), None)


def _apply_table_purpose(connection: DuckDBConnection, fingerprint: str, option: str) -> None:
    """`table_purpose` acts on the views: the matching tables become sales or reference now."""
    kind = "transaction" if option == "sales" else "reference"
    for table in load_catalog(connection):
        if table.fingerprint == fingerprint:
            connection.execute(
                "UPDATE meta.catalog_tables SET table_kind = ? WHERE table_id = ?",
                [kind, table.table_id],
            )


def update_rule(connection: DuckDBConnection, wanted: str, option: str) -> UpdateResult:
    _ensure(connection)
    found = _find(connection, wanted)
    if found is None:
        return "not_found"
    rule_type, rule_key = found
    if option not in {value for value, _label in OPTIONS[rule_type]}:
        return "invalid_option"
    connection.execute(
        "UPDATE meta.workspace_rules SET option_value = ? WHERE rule_type = ? AND rule_key = ?",
        [option, rule_type, rule_key],
    )
    connection.execute(
        f"INSERT INTO {CHANGES_TABLE} VALUES (?, ?, ?) "
        "ON CONFLICT (rule_type, rule_key) DO UPDATE SET updated_at = excluded.updated_at",
        [rule_type, rule_key, datetime.now(TIMEZONE).isoformat()],
    )
    if rule_type == "table_purpose":
        _apply_table_purpose(connection, rule_key, option)
    return "updated"


def delete_rule(connection: DuckDBConnection, wanted: str) -> bool:
    """The question is asked again at the next import that needs it (§4.1)."""
    _ensure(connection)
    found = _find(connection, wanted)
    if found is None:
        return False
    rule_type, rule_key = found
    for table in ("meta.workspace_rules", CHANGES_TABLE):
        connection.execute(
            f"DELETE FROM {table} WHERE rule_type = ? AND rule_key = ?", [rule_type, rule_key]
        )
    return True


def get_rule(connection: DuckDBConnection, wanted: str) -> dict[str, Any] | None:
    return next((rule for rule in list_rules(connection) if rule["id"] == wanted), None)
