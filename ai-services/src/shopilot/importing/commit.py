"""Atomic writing of staged import batches into a workspace warehouse."""

import json
import logging
import re
from collections.abc import Sequence
from datetime import date, datetime
from decimal import Decimal
from typing import cast

from shopilot.api.schemas import ImportBatch, ImportReport, ImportStatus
from shopilot.db.connection import DuckDBConnection
from shopilot.importing.models import RawTable
from shopilot.importing.normalize import normalize_value
from shopilot.importing.roles import StagedTable, column_set_fingerprint
from shopilot.importing.store import (
    load_batch,
    load_order_tables,
    load_source_paths,
    load_staged_tables,
    load_workspace_rules,
    save_batch,
)

logger = logging.getLogger(__name__)
type Scalar = str | int | float | bool | date | datetime | Decimal | None
COMMIT_FAILURE_MESSAGE = "Không thể hoàn tất nhập dữ liệu. Vui lòng thử lại."


class ImportCommitError(RuntimeError):
    """A commit failure that is safe to report to the user."""


def _quote_identifier(identifier: str) -> str:
    return '"' + identifier.replace('"', '""') + '"'


def _physical_name(table_id: str) -> str:
    safe_id = re.sub(r"[^a-zA-Z0-9_]", "", table_id)
    if not safe_id:
        raise ValueError("Invalid generated table id")
    return f"t_{safe_id}"


def _column_type(data_type: str) -> str:
    return {
        "text": "VARCHAR",
        "integer": "BIGINT",
        "decimal": "DOUBLE",
        "money": "BIGINT",
        "date": "DATE",
        "datetime": "TIMESTAMP",
        "boolean": "BOOLEAN",
    }[data_type]


def _column_type_for_values(data_type: str, values: Sequence[object]) -> str:
    target = _column_type(data_type)
    if target == "VARCHAR":
        return target
    non_null = [value for value in values if value is not None]
    if target == "BIGINT":
        compatible = all(
            isinstance(value, int)
            and not isinstance(value, bool)
            or isinstance(value, Decimal)
            and value == value.to_integral_value()
            for value in non_null
        )
    elif target == "DOUBLE":
        compatible = all(
            isinstance(value, (int, float, Decimal)) and not isinstance(value, bool)
            for value in non_null
        )
    elif target == "DATE":
        compatible = all(
            isinstance(value, date) and not isinstance(value, datetime) for value in non_null
        )
    elif target == "TIMESTAMP":
        compatible = all(isinstance(value, (date, datetime)) for value in non_null)
    else:
        compatible = all(isinstance(value, bool) for value in non_null)
    return target if compatible else "VARCHAR"


def _canonical(value: Scalar) -> Scalar:
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    return value


def _row_signature(row: Sequence[Scalar]) -> tuple[Scalar, ...]:
    return tuple(_canonical(value) for value in row)


def _as_scalar(value: object) -> Scalar:
    if value is None or isinstance(value, (str, int, float, bool, date, datetime, Decimal)):
        return value
    return str(value)


def _roles(staged: StagedTable) -> dict[str, str]:
    return {
        column.name: column.detected_role
        for column in staged.columns
        if column.detected_role is not None
    }


def _index_for_role(staged: StagedTable, role: str) -> int | None:
    return next(
        (index for index, column in enumerate(staged.columns) if column.detected_role == role),
        None,
    )


def _source_name(batch: ImportBatch, file_name: str) -> str:
    file_entry = next((item for item in batch.files if item.file_name == file_name), None)
    return file_name if file_entry is None else file_entry.source_name


def _existing_physical_name(connection: DuckDBConnection, table_id: str) -> str | None:
    result = connection.execute(
        "SELECT physical_name FROM meta.catalog_tables WHERE table_id = ?", [table_id]
    ).fetchone()
    return None if result is None else str(result[0])


def _ensure_table(
    connection: DuckDBConnection,
    batch: ImportBatch,
    staged: StagedTable,
    raw: RawTable,
) -> tuple[str, str, bool]:
    names = [column.name for column in staged.columns]
    normalized_names = [name.casefold() for name in names]
    if not names or len(set(normalized_names)) != len(normalized_names):
        raise ValueError("Staged table has no columns or duplicate column names")

    physical_name = (
        _existing_physical_name(connection, staged.append_to_table_id)
        if staged.append_to_table_id is not None
        else None
    )
    is_new_table = physical_name is None
    table_id = staged.staged_table_id if is_new_table else staged.append_to_table_id
    if table_id is None:
        raise ValueError("Missing import table id")
    if physical_name is None:
        physical_name = _physical_name(table_id)
        definitions: list[str] = []
        for index, column in enumerate(staged.columns):
            values = [row[index] if index < len(row) else None for row in raw.rows]
            definitions.append(
                f"{_quote_identifier(column.name)} "
                f"{_column_type_for_values(column.data_type, values)}"
            )
        definitions.extend(
            [
                '"_row_id" BIGINT',
                '"_batch_id" VARCHAR NOT NULL',
                '"_source_file" VARCHAR NOT NULL',
            ]
        )
        connection.execute(
            f"CREATE TABLE main.{_quote_identifier(physical_name)} ({', '.join(definitions)})"
        )
        roles_json = json.dumps(_roles(staged), ensure_ascii=False)
        connection.execute(
            """
            INSERT INTO meta.catalog_tables
                (table_id, table_name, source_name, table_kind, physical_name, row_count,
                 columns_json, roles_json)
            VALUES (?, ?, ?, ?, ?, 0, ?::JSON, ?::JSON)
            """,
            [
                table_id,
                staged.name,
                _source_name(batch, raw.source_file),
                staged.kind,
                physical_name,
                json.dumps(names, ensure_ascii=False),
                roles_json,
            ],
        )
    else:
        existing_columns = connection.execute(
            "SELECT columns_json FROM meta.catalog_tables WHERE table_id = ?", [table_id]
        ).fetchone()
        if existing_columns is None:
            raise ValueError("Append target metadata is missing")
        existing = (
            json.loads(existing_columns[0])
            if isinstance(existing_columns[0], str)
            else existing_columns[0]
        )
        if not isinstance(existing, list):
            raise ValueError("Append target columns are invalid")
        existing_column_values = cast(list[object], existing)
        existing_names: list[str] = []
        for column_name in existing_column_values:
            if not isinstance(column_name, str):
                raise ValueError("Append target columns are invalid")
            existing_names.append(column_name)
        if column_set_fingerprint(existing_names) != column_set_fingerprint(names):
            raise ValueError("Append target columns do not match")
        existing_names_by_key = {name.casefold(): name for name in existing_names}
        existing_types_raw = connection.execute(
            f"DESCRIBE SELECT * FROM main.{_quote_identifier(physical_name)}"
        ).fetchall()
        existing_types = {str(row[0]).casefold(): str(row[1]).upper() for row in existing_types_raw}
        for index, column in enumerate(staged.columns):
            existing_type = existing_types.get(column.name.casefold())
            incoming_values = [row[index] if index < len(row) else None for row in raw.rows]
            incoming_type = _column_type_for_values(column.data_type, incoming_values)
            if existing_type is not None and existing_type != incoming_type:
                existing_column_name = existing_names_by_key.get(
                    column.name.casefold(), column.name
                )
                connection.execute(
                    f"ALTER TABLE main.{_quote_identifier(physical_name)} ALTER COLUMN "
                    f"{_quote_identifier(existing_column_name)} "
                    "SET DATA TYPE VARCHAR"
                )
        existing_names_by_key = {name.casefold(): name for name in existing_names}
        persisted_roles = {
            existing_names_by_key[name.casefold()]: role for name, role in _roles(staged).items()
        }
        connection.execute(
            """
            UPDATE meta.catalog_tables
            SET table_kind = ?, roles_json = ?::JSON
            WHERE table_id = ?
            """,
            [staged.kind, json.dumps(persisted_roles, ensure_ascii=False), table_id],
        )
    return table_id, physical_name, is_new_table


def _insert_row(
    connection: DuckDBConnection,
    physical_name: str,
    names: Sequence[str],
    row: Sequence[Scalar],
    *,
    batch_id: str,
    source_file: str,
) -> None:
    row_id_result = connection.execute(
        f'SELECT COALESCE(max("_row_id"), 0) + 1 FROM main.{_quote_identifier(physical_name)}'
    ).fetchone()
    next_id = 1 if row_id_result is None else int(row_id_result[0])
    columns = [*names, "_row_id", "_batch_id", "_source_file"]
    values = [*(row[index] if index < len(row) else None for index in range(len(names)))]
    values.extend([next_id, batch_id, source_file])
    quoted = ", ".join(_quote_identifier(column) for column in columns)
    placeholders = ", ".join("?" for _ in columns)
    connection.execute(
        f"INSERT INTO main.{_quote_identifier(physical_name)} ({quoted}) VALUES ({placeholders})",
        values,
    )


def _existing_signatures(
    connection: DuckDBConnection, physical_name: str, names: list[str]
) -> set[tuple[Scalar, ...]]:
    columns = ", ".join(_quote_identifier(name) for name in names)
    rows = connection.execute(
        f"SELECT {columns} FROM main.{_quote_identifier(physical_name)}"
    ).fetchall()
    return {_row_signature([_as_scalar(value) for value in row]) for row in rows}


def _row_key(
    row: Sequence[Scalar], record_index: int, product_index: int | None
) -> tuple[Scalar, ...] | None:
    record_id = row[record_index] if record_index < len(row) else None
    if record_id is None or str(record_id).strip() == "":
        return None
    key: list[Scalar] = [str(record_id).strip()]
    if product_index is not None:
        product = row[product_index] if product_index < len(row) else None
        key.append(None if product is None else str(product).strip())
    return tuple(key)


def _write_table(
    connection: DuckDBConnection,
    batch: ImportBatch,
    staged: StagedTable,
    raw: RawTable,
    workspace_rules: dict[tuple[str, str], str],
    known_order_ids: set[str],
) -> dict[str, object]:
    table_id, physical_name, _is_new = _ensure_table(connection, batch, staged, raw)
    names = [column.name for column in staged.columns]
    record_index = _index_for_role(staged, "record_id")
    product_index = _index_for_role(staged, "product")
    date_index = _index_for_role(staged, "event_time")
    is_line_candidate = (
        staged.kind == "transaction" and record_index is not None and product_index is not None
    )
    line_record_ids = (
        [
            str(row[record_index]).strip()
            for row in raw.rows
            if record_index is not None
            and record_index < len(row)
            and row[record_index] is not None
            and str(row[record_index]).strip()
        ]
        if is_line_candidate
        else []
    )
    is_line_table = (
        bool(line_record_ids)
        and sum(record_id in known_order_ids for record_id in line_record_ids)
        / len(line_record_ids)
        >= 0.95
    )
    orphan_line_count = 0
    fingerprint = column_set_fingerprint([column.original_name for column in raw.columns])
    duplicate_option = workspace_rules.get(("duplicate_rows", fingerprint), "drop")
    signatures = _existing_signatures(connection, physical_name, names)
    signatures_from_existing = set(signatures)
    seen_batch_signatures: set[tuple[Scalar, ...]] = set()
    handled_keys: set[tuple[Scalar, ...]] = set()
    rows_added = 0
    rows_overwritten = 0
    rows_skipped = 0
    duplicate_drop = False
    date_values: list[date] = []

    for row in raw.rows:
        padded: list[Scalar] = [
            _as_scalar(row[index]) if index < len(row) else None for index in range(len(names))
        ]
        status_index = _index_for_role(staged, "status")
        if status_index is not None and status_index < len(padded):
            status_value = padded[status_index]
            if isinstance(status_value, str):
                status_rule = workspace_rules.get(
                    ("unknown_status", status_value.strip().casefold())
                )
                if status_rule is not None:
                    padded[status_index] = status_rule
        if date_index is not None and date_index < len(padded):
            raw_date = padded[date_index]
            date_option = workspace_rules.get(("date_order", f"{fingerprint}:{names[date_index]}"))
            if isinstance(raw_date, str) and date_option in {"dmy", "mdy"}:
                padded[date_index] = _as_scalar(
                    normalize_value(raw_date, "date", day_first=date_option == "dmy")
                )
            value = padded[date_index]
            try:
                if isinstance(value, datetime):
                    date_values.append(value.date())
                elif isinstance(value, date):
                    date_values.append(value)
                else:
                    date_values.append(date.fromisoformat(str(value)))
            except ValueError:
                pass
        if is_line_table and record_index is not None:
            record_id = padded[record_index]
            if record_id is None or str(record_id).strip() not in known_order_ids:
                orphan_line_count += 1
        signature = _row_signature(padded)
        is_batch_duplicate = signature in seen_batch_signatures
        seen_batch_signatures.add(signature)
        if is_batch_duplicate and duplicate_option == "drop":
            rows_skipped += 1
            duplicate_drop = True
            continue
        if record_index is None:
            signature = _row_signature(padded)
            if signature in signatures:
                is_same_batch_duplicate = signature not in signatures_from_existing
                if not (is_same_batch_duplicate and duplicate_option == "keep"):
                    rows_skipped += 1
                    duplicate_drop = True
                    continue
            signatures.add(signature)
            rows_added += 1
        elif is_batch_duplicate and duplicate_option == "keep":
            rows_added += 1
        else:
            key = _row_key(padded, record_index, product_index)
            if key is not None:
                key_columns = [names[record_index]]
                key_values: list[Scalar] = [padded[record_index]]
                if product_index is not None:
                    key_columns.append(names[product_index])
                    key_values.append(padded[product_index])
                predicate = " AND ".join(
                    f"{_quote_identifier(column)} IS NOT DISTINCT FROM ?" for column in key_columns
                )
                found = connection.execute(
                    f"SELECT count(*) FROM main.{_quote_identifier(physical_name)} "
                    f"WHERE {predicate}",
                    key_values,
                ).fetchone()
                count = 0 if found is None else int(found[0])
                if count:
                    connection.execute(
                        f"DELETE FROM main.{_quote_identifier(physical_name)} WHERE {predicate}",
                        key_values,
                    )
                    rows_overwritten += 1
                elif key in handled_keys:
                    connection.execute(
                        f"DELETE FROM main.{_quote_identifier(physical_name)} WHERE "
                        f'{predicate} AND "_batch_id" = ?',
                        [*key_values, batch.id],
                    )
                    rows_overwritten += 1
                else:
                    rows_added += 1
                handled_keys.add(key)
            else:
                rows_added += 1

        _insert_row(
            connection,
            physical_name,
            names,
            padded,
            batch_id=batch.id,
            source_file=raw.source_file,
        )
        if record_index is None:
            signatures.add(_row_signature(padded))

    actual_count = connection.execute(
        f"SELECT count(*) FROM main.{_quote_identifier(physical_name)}"
    ).fetchone()
    connection.execute(
        "UPDATE meta.catalog_tables SET row_count = ? WHERE table_id = ?",
        [0 if actual_count is None else int(actual_count[0]), table_id],
    )
    skip_reasons: list[dict[str, object]] = []
    if duplicate_drop:
        skip_reasons.append({"reason": "Dòng trùng đã được bỏ qua.", "count": rows_skipped})
    if orphan_line_count:
        skip_reasons.append({"reason": "Dòng không có đơn tương ứng.", "count": orphan_line_count})

    table_name_result = connection.execute(
        "SELECT table_name FROM meta.catalog_tables WHERE table_id = ?", [table_id]
    ).fetchone()

    date_range: dict[str, str] | None = None
    if date_values:
        date_range = {"start": min(date_values).isoformat(), "end": max(date_values).isoformat()}

    return {
        "tableId": table_id,
        "tableName": staged.name if table_name_result is None else str(table_name_result[0]),
        "rowsAdded": rows_added,
        "rowsOverwritten": rows_overwritten,
        "rowsSkipped": rows_skipped,
        "skipReasons": skip_reasons,
        "dateRange": date_range,
        "unmappedStatusValues": [],
    }


def commit_import(connection: DuckDBConnection, batch_id: str) -> ImportBatch:
    batch = load_batch(connection, batch_id)
    if batch is None:
        raise ImportCommitError(COMMIT_FAILURE_MESSAGE)
    if batch.status == ImportStatus.completed:
        return batch
    if batch.status != ImportStatus.committing:
        return batch
    paths = load_source_paths(connection, batch_id)
    staged_tables = load_staged_tables(connection, batch_id)
    try:
        connection.execute("BEGIN TRANSACTION")
        workspace_rules = load_workspace_rules(connection)
        known_order_ids = {
            str(value).strip()
            for table in load_order_tables(connection)
            for value in table.record_ids
            if value is not None
        }
        for staged, raw in staged_tables:
            roles = _roles(staged)
            role_values = set(roles.values())
            if "record_id" not in role_values or "product" in role_values:
                continue
            record_index = _index_for_role(staged, "record_id")
            if record_index is None:
                continue
            known_order_ids.update(
                str(row[record_index]).strip()
                for row in raw.rows
                if record_index < len(row) and row[record_index] is not None
            )
        reports = [
            _write_table(connection, batch, staged, raw, workspace_rules, known_order_ids)
            for staged, raw in staged_tables
        ]
        batch.report = ImportReport.model_validate(
            {"tables": reports, "productGroupSuggestions": 0}
        )
        batch.status = ImportStatus.completed
        batch.error = None
        save_batch(connection, batch, paths, reserved_rows=0)
        connection.execute("COMMIT")
    except Exception as error:
        try:
            connection.execute("ROLLBACK")
        except Exception:
            logger.exception("Import transaction rollback failed")
        logger.error(
            "Import commit failed",
            extra={"batch_id": batch_id, "error_type": type(error).__name__},
        )
        batch.status = ImportStatus.failed
        batch.error = COMMIT_FAILURE_MESSAGE
        batch.report = None
        try:
            save_batch(connection, batch, paths, reserved_rows=0)
        except Exception:
            logger.exception("Failed to persist import failure status")
        raise ImportCommitError(COMMIT_FAILURE_MESSAGE) from error
    return batch
