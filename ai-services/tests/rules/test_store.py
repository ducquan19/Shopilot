"""Rulebook store: wording per type, newest first, `table_purpose` acting at once (§4.1)."""

import json
from pathlib import Path

import pytest

from shopilot.catalog.refresh import rebuild_views
from shopilot.db.connection import DuckDBConnection, connect
from shopilot.importing.roles import column_set_fingerprint
from shopilot.importing.store import ensure_import_schema
from shopilot.rules.store import list_rules, update_rule
from shopilot.rules.templates import APPLIES_TO, parse_rule_type, subject
from tests.catalog.test_semantic import add_rule, add_table

COLUMNS = ("Mã phiếu", "Thời gian", "Giá trị")
ROLES = {"Mã phiếu": "record_id", "Thời gian": "event_time", "Giá trị": "amount"}


@pytest.fixture
def db(tmp_path: Path) -> DuckDBConnection:
    connection = connect(tmp_path / "warehouse.duckdb")
    ensure_import_schema(connection)
    return connection


@pytest.mark.parametrize(
    ("rule_type", "key", "expected", "applies"),
    [
        (
            "order_amount_gap",
            "fp:15000",
            "Khoản 15.000đ ngoài tiền món của đơn (HoaDon)",
            "immediately",
        ),
        ("table_purpose", "fp", "Bảng HoaDon", "immediately"),
        ("unknown_status", "đang giao dịch", 'Trạng thái "đang giao dịch"', "next_import"),
        ("duplicate_rows", "fp", "Dòng giống hệt nhau trong HoaDon", "next_import"),
        (
            "date_order",
            "fp:Thời gian",
            'Thứ tự ngày tháng trong cột "Thời gian" (HoaDon)',
            "next_import",
        ),
    ],
)
def test_rule_wording(rule_type: str, key: str, expected: str, applies: str) -> None:
    parsed = parse_rule_type(rule_type)
    assert parsed is not None
    assert subject(parsed, key, "HoaDon.xlsx") == expected
    assert APPLIES_TO[parsed] == applies


def batch(db: DuckDBConnection, batch_id: str, created_at: str) -> None:
    db.execute(
        "INSERT INTO meta.import_batches VALUES (?, 'completed', now(), ?::JSON, '[]', 0)",
        [batch_id, json.dumps({"createdAt": created_at})],
    )


def test_newest_first_with_the_batch_time(db: DuckDBConnection) -> None:
    batch(db, "b1", "2026-09-01T10:00:00+07:00")
    batch(db, "b2", "2026-09-02T10:00:00+07:00")
    db.execute(
        "INSERT INTO meta.workspace_rules VALUES ('unknown_status', 'a', 'pending', 'b1', 'x.csv')"
    )
    db.execute(
        "INSERT INTO meta.workspace_rules VALUES ('unknown_status', 'b', 'pending', 'b2', 'y.csv')"
    )
    rules = list_rules(db)
    assert [r["subject"] for r in rules] == ['Trạng thái "b"', 'Trạng thái "a"']
    assert rules[0]["createdAt"] == "2026-09-02T10:00:00+07:00"


def test_table_purpose_changes_the_views_at_once(db: DuckDBConnection) -> None:
    add_table(
        db,
        "cash",
        "Cửa hàng - SoQuy",
        COLUMNS,
        ROLES,
        [["P1", "2026-08-01", "90000"]],
        kind="reference",
    )
    add_rule(db, "table_purpose", column_set_fingerprint(list(COLUMNS)), "not_sales", "SoQuy.xlsx")
    rebuild_views(db)
    assert db.execute("SELECT count(*) FROM v_orders").fetchone() == (0,)
    [rule] = list_rules(db)
    assert update_rule(db, rule["id"], "sales") == "updated"
    rebuild_views(db)
    assert db.execute("SELECT count(*) FROM v_orders").fetchone() == (1,)
    assert update_rule(db, rule["id"], "maybe") == "invalid_option"
    assert update_rule(db, "nope", "sales") == "not_found"
