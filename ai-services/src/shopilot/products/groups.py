"""Product merging (F05, `specs/domains.md` §5).

**SuggestProductGroups** (after each RefreshCatalog) groups product names of the sales tables
whose normalized form is equal ("Trà sữa trân châu (L)" ~ "tra sua tran chau size L"). Names that
match a `confirmed` group join it automatically; a `rejected` group is never suggested again.
Confirmed groups are written to the `product_aliases` table that `v_tx` joins (`semantic/views.py`),
so every metric, answer and recommendation aggregates by group under the shortest name.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from typing import Literal

from shopilot.catalog.semantic import CatalogTable
from shopilot.db.connection import DuckDBConnection
from shopilot.semantic.views import ident

GroupStatus = Literal["suggested", "confirmed", "rejected"]
GROUP_STATUSES: tuple[GroupStatus, ...] = ("suggested", "confirmed", "rejected")
GROUPS_TABLE = "meta.product_groups"
MEMBERS_TABLE = "meta.product_group_members"
ALIASES_TABLE = "product_aliases"
"""In the main schema, next to the user tables: `v_tx` joins it by name."""

SAME_SPELLING = 0.95
"""Names that differ only in case or spacing."""
SAME_LETTERS = 0.85
"""Names that also differ in diacritics, brackets or the word "size"."""

_NOISE = re.compile(r"[()\[\]{}\-_.,/]+")
_SIZE = re.compile(r"\bsize\b")
_SPACES = re.compile(r"\s+")


def _strip_marks(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text)
    folded = "".join(c for c in decomposed if unicodedata.category(c) != "Mn")
    return folded.replace("đ", "d").replace("Đ", "D")


def spelling_key(name: str) -> str:
    """Case and spacing only: "Cold  brew (L)" ~ "Cold brew (L)"."""
    return _SPACES.sub(" ", unicodedata.normalize("NFC", name).casefold()).strip()


def group_key(name: str) -> str:
    """Names with equal keys are suggested as one product."""
    text = _strip_marks(unicodedata.normalize("NFC", name)).casefold()
    text = _SIZE.sub(" ", _NOISE.sub(" ", text))
    return _SPACES.sub(" ", text).strip()


@dataclass(frozen=True)
class Member:
    id: str
    group_id: str
    name: str
    source_name: str
    table_id: str
    rows: int
    excluded: bool


@dataclass(frozen=True)
class Group:
    id: str
    status: GroupStatus
    key: str
    confidence: float
    members: tuple[Member, ...]

    @property
    def active(self) -> tuple[Member, ...]:
        return tuple(m for m in self.members if not m.excluded)

    @property
    def display_name(self) -> str:
        """Shortest name; on a tie the most frequent, then alphabetical (§5)."""
        rows: dict[str, int] = {}
        for member in self.active or self.members:
            rows[member.name] = rows.get(member.name, 0) + member.rows
        return min(rows, key=lambda name: (len(name), -rows[name], name))


def parse_status(value: object) -> GroupStatus | None:
    for status in GROUP_STATUSES:
        if status == value:
            return status
    return None


def _id(*parts: str) -> str:
    return hashlib.sha256("\x1f".join(parts).encode("utf-8")).hexdigest()[:24]


def ensure_product_schema(connection: DuckDBConnection) -> None:
    connection.execute("CREATE SCHEMA IF NOT EXISTS meta")
    connection.execute(
        f"CREATE TABLE IF NOT EXISTS {GROUPS_TABLE} (group_id VARCHAR PRIMARY KEY, "
        "status VARCHAR NOT NULL, group_key VARCHAR NOT NULL, confidence DOUBLE NOT NULL, "
        "created_at TIMESTAMPTZ NOT NULL DEFAULT now())"
    )
    connection.execute(
        f"CREATE TABLE IF NOT EXISTS {MEMBERS_TABLE} (member_id VARCHAR PRIMARY KEY, "
        "group_id VARCHAR NOT NULL, name VARCHAR NOT NULL, source_name VARCHAR NOT NULL, "
        "table_id VARCHAR NOT NULL, row_count BIGINT NOT NULL, excluded BOOLEAN NOT NULL)"
    )


def load_groups(connection: DuckDBConnection, status: GroupStatus | None = None) -> list[Group]:
    ensure_product_schema(connection)
    where = "" if status is None else "WHERE status = ?"
    rows: list[tuple[object, ...]] = connection.execute(
        f"SELECT group_id, status, group_key, confidence FROM {GROUPS_TABLE} {where} "
        "ORDER BY created_at, group_id",
        [] if status is None else [status],
    ).fetchall()
    members: dict[str, list[Member]] = {}
    for row in connection.execute(
        f"SELECT member_id, group_id, name, source_name, table_id, row_count, excluded "
        f"FROM {MEMBERS_TABLE} ORDER BY name, table_id"
    ).fetchall():
        member = Member(
            str(row[0]),
            str(row[1]),
            str(row[2]),
            str(row[3]),
            str(row[4]),
            int(row[5]),
            bool(row[6]),
        )
        members.setdefault(member.group_id, []).append(member)
    groups: list[Group] = []
    for group_id, group_status, key, confidence in rows:
        parsed = parse_status(group_status)
        if parsed is None:
            continue
        groups.append(
            Group(
                str(group_id),
                parsed,
                str(key),
                float(str(confidence)),
                tuple(members.get(str(group_id), [])),
            )
        )
    return groups


def get_group(connection: DuckDBConnection, group_id: str) -> Group | None:
    return next((g for g in load_groups(connection) if g.id == group_id), None)


def product_names(
    connection: DuckDBConnection, tables: Sequence[CatalogTable]
) -> list[tuple[CatalogTable, str, int]]:
    """Distinct product names of the sales tables, with their row counts."""
    names: list[tuple[CatalogTable, str, int]] = []
    for table in tables:
        column = table.role("product")
        if table.kind != "transaction" or column is None:
            continue
        expression = f"NULLIF(trim(CAST({ident(column)} AS VARCHAR)), '')"
        for name, count in connection.execute(
            f"SELECT {expression}, count(*) FROM main.{ident(table.physical_name)} "
            f"WHERE {expression} IS NOT NULL GROUP BY 1"
        ).fetchall():
            names.append((table, str(name), int(count)))
    return names


def _confidence(names: Iterable[str]) -> float:
    return SAME_SPELLING if len({spelling_key(name) for name in names}) == 1 else SAME_LETTERS


def suggest_product_groups(connection: DuckDBConnection, tables: Sequence[CatalogTable]) -> int:
    """SuggestProductGroups; returns the number of `suggested` groups."""
    ensure_product_schema(connection)
    groups = load_groups(connection)
    by_key: dict[str, Group] = {}
    for group in groups:
        # A key has one live group; a rejected one blocks new suggestions for that key.
        if group.key not in by_key or group.status != "rejected":
            by_key[group.key] = group
    found: dict[str, list[tuple[CatalogTable, str, int]]] = {}
    for table, name, count in product_names(connection, tables):
        found.setdefault(group_key(name), []).append((table, name, count))
    for key, entries in sorted(found.items()):
        if len({name for _table, name, _count in entries}) < 2 and key not in by_key:
            continue
        group = by_key.get(key)
        if group is not None and group.status == "rejected":
            continue
        if group is None:
            group_id = _id("group", key)
            connection.execute(
                f"INSERT INTO {GROUPS_TABLE} (group_id, status, group_key, confidence) "
                "VALUES (?, 'suggested', ?, ?)",
                [group_id, key, _confidence(name for _t, name, _c in entries)],
            )
        else:
            group_id = group.id
        for table, name, count in entries:
            connection.execute(
                f"INSERT INTO {MEMBERS_TABLE} VALUES (?, ?, ?, ?, ?, ?, false) "
                "ON CONFLICT (member_id) DO UPDATE SET row_count = excluded.row_count",
                [
                    _id("member", group_id, table.table_id, name),
                    group_id,
                    name,
                    table.source_name,
                    table.table_id,
                    count,
                ],
            )
    row = connection.execute(
        f"SELECT count(*) FROM {GROUPS_TABLE} WHERE status = 'suggested'"
    ).fetchone()
    return 0 if row is None else int(row[0])


def accept_group(
    connection: DuckDBConnection, group: Group, exclude_member_ids: Iterable[str]
) -> Group:
    """Confirm with the remaining names; fewer than 2 names left → `rejected` (contract)."""
    excluded = set(exclude_member_ids)
    for member in group.members:
        connection.execute(
            f"UPDATE {MEMBERS_TABLE} SET excluded = ? WHERE member_id = ?",
            [member.id in excluded, member.id],
        )
    names = {m.name for m in group.members if m.id not in excluded}
    status: GroupStatus = "confirmed" if len(names) >= 2 else "rejected"
    connection.execute(
        f"UPDATE {GROUPS_TABLE} SET status = ? WHERE group_id = ?", [status, group.id]
    )
    updated = get_group(connection, group.id)
    assert updated is not None
    return updated


def reject_group(connection: DuckDBConnection, group: Group) -> Group:
    connection.execute(
        f"UPDATE {GROUPS_TABLE} SET status = 'rejected' WHERE group_id = ?", [group.id]
    )
    updated = get_group(connection, group.id)
    assert updated is not None
    return updated


def undo_group(connection: DuckDBConnection, group: Group) -> None:
    """Members become separate products again; the names may be suggested after a new import."""
    connection.execute(f"DELETE FROM {MEMBERS_TABLE} WHERE group_id = ?", [group.id])
    connection.execute(f"DELETE FROM {GROUPS_TABLE} WHERE group_id = ?", [group.id])


def write_aliases(connection: DuckDBConnection) -> str | None:
    """(Re)write `product_aliases` from the confirmed groups; None when there are none."""
    groups = load_groups(connection, "confirmed")
    connection.execute(f"DROP TABLE IF EXISTS main.{ident(ALIASES_TABLE)}")
    if not groups:
        return None
    connection.execute(f"CREATE TABLE main.{ident(ALIASES_TABLE)} (alias VARCHAR, product VARCHAR)")
    pairs = sorted(
        {(member.name, group.display_name) for group in groups for member in group.active}
    )
    connection.executemany(f"INSERT INTO main.{ident(ALIASES_TABLE)} VALUES (?, ?)", pairs)
    return ALIASES_TABLE


def group_json(group: Group) -> dict[str, object]:
    members = group.active if group.status == "confirmed" else group.members
    return {
        "id": group.id,
        "status": group.status,
        "displayName": group.display_name,
        "confidence": group.confidence,
        "members": [
            {"id": m.id, "name": m.name, "sourceName": m.source_name, "tableId": m.table_id}
            for m in members
        ],
    }
