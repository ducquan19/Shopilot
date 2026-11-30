"""Product merging (F05, domains §5): keys, display names, suggestions, auto-merge."""

from collections.abc import Sequence
from pathlib import Path

import pytest

from shopilot.catalog.refresh import rebuild_views, refresh_workspace
from shopilot.catalog.semantic import load_catalog
from shopilot.db.connection import DuckDBConnection, connect
from shopilot.importing.store import ensure_import_schema
from shopilot.products.groups import (
    accept_group,
    group_key,
    load_groups,
    reject_group,
    suggest_product_groups,
    undo_group,
)
from tests.catalog.test_semantic import add_table

COLUMNS = ("Mã đơn", "Ngày", "Món", "Thành tiền")
ROLES = {"Mã đơn": "record_id", "Ngày": "event_time", "Món": "product", "Thành tiền": "amount"}


@pytest.mark.parametrize(
    ("a", "b", "same"),
    [
        ("Trà sữa trân châu (L)", "tra sua tran chau size L", True),
        ("Cold  brew (L)", "Cold brew (L)", True),
        ("Hồng Trà Sữa (m)", "Hong tra sua (M)", True),
        ("TOPPING PUDDING TRỨNG", "Topping Pudding trứng", True),
        ("Trà sữa trân châu (L)", "Trà sữa trân châu (M)", False),
        ("Cà phê sữa (M)", "Cà phê muối (M)", False),
    ],
)
def test_group_key(a: str, b: str, same: bool) -> None:
    assert (group_key(a) == group_key(b)) is same


@pytest.fixture
def db(tmp_path: Path) -> DuckDBConnection:
    connection = connect(tmp_path / "warehouse.duckdb")
    ensure_import_schema(connection)
    return connection


def sales(
    connection: DuckDBConnection, table_id: str, source: str, names: Sequence[tuple[str, int]]
) -> None:
    rows: list[list[object]] = []
    for name, count in names:
        start = len(rows)
        for i in range(count):
            rows.append([f"{table_id}{start + i}", "2026-08-01", name, "10000"])
    add_table(connection, table_id, f"{source} - {table_id}", COLUMNS, ROLES, rows, source=source)


def test_suggests_names_across_sources_under_the_shortest_name(db: DuckDBConnection) -> None:
    sales(db, "store", "Cửa hàng", [("Trà sữa trân châu (L)", 3), ("Cà phê sữa (M)", 2)])
    sales(db, "online", "Giao hàng online", [("tra sua tran chau size L", 1)])
    assert suggest_product_groups(db, load_catalog(db)) == 1
    [group] = load_groups(db)
    assert group.status == "suggested"
    assert group.display_name == "Trà sữa trân châu (L)"
    assert group.confidence == 0.85
    assert {(m.name, m.source_name) for m in group.members} == {
        ("Trà sữa trân châu (L)", "Cửa hàng"),
        ("tra sua tran chau size L", "Giao hàng online"),
    }


def test_on_equal_length_the_most_frequent_name_is_shown(db: DuckDBConnection) -> None:
    sales(db, "store", "Cửa hàng", [("Hồng trà sữa (M)", 5), ("Hong tra sua (M)", 1)])
    suggest_product_groups(db, load_catalog(db))
    [group] = load_groups(db)
    assert group.display_name == "Hồng trà sữa (M)"


def test_accepted_groups_aggregate_in_the_views(db: DuckDBConnection) -> None:
    sales(db, "store", "Cửa hàng", [("Trà sữa trân châu (L)", 3)])
    sales(db, "online", "Giao hàng online", [("tra sua tran chau size L", 2)])
    result = refresh_workspace(db)
    assert result.suggested_groups == 1
    products = "SELECT product, count(*) FROM v_tx GROUP BY 1 ORDER BY 1"
    assert db.execute(products).fetchall() == [
        ("Trà sữa trân châu (L)", 3),
        ("tra sua tran chau size L", 2),
    ]
    [group] = load_groups(db)
    accept_group(db, group, [])
    rebuild_views(db)
    assert db.execute(products).fetchall() == [("Trà sữa trân châu (L)", 5)]

    undo_group(db, group)
    rebuild_views(db)
    assert len(db.execute(products).fetchall()) == 2


def test_accepting_with_fewer_than_two_names_rejects(db: DuckDBConnection) -> None:
    sales(db, "store", "Cửa hàng", [("Cold brew (L)", 1), ("Cold  brew (L)", 1)])
    suggest_product_groups(db, load_catalog(db))
    [group] = load_groups(db)
    updated = accept_group(db, group, [group.members[0].id])
    assert updated.status == "rejected"


def test_a_new_import_merges_known_names_and_never_resuggests_rejected(
    db: DuckDBConnection,
) -> None:
    sales(db, "store", "Cửa hàng", [("Cà phê sữa (M)", 2), ("Bạc xỉu (M)", 2)])
    sales(db, "online", "Giao hàng online", [("ca phe sua size M", 1), ("bac xiu size M", 1)])
    suggest_product_groups(db, load_catalog(db))
    coffee, bac_xiu = sorted(load_groups(db), key=lambda g: g.display_name, reverse=True)
    assert coffee.display_name == "Cà phê sữa (M)"
    accept_group(db, coffee, [])
    reject_group(db, bac_xiu)

    sales(db, "grab", "GrabFood", [("CA PHE SUA (M)", 1), ("BAC XIU (M)", 1)])
    assert suggest_product_groups(db, load_catalog(db)) == 0
    groups = {g.display_name: g for g in load_groups(db)}
    assert "CA PHE SUA (M)" in {m.name for m in groups["Cà phê sữa (M)"].active}
    assert groups["Bạc xỉu (M)"].status == "rejected"
    assert "BAC XIU (M)" not in {m.name for m in groups["Bạc xỉu (M)"].members}
