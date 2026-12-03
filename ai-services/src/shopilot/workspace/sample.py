"""The pre-built sample workspace (F02 "Dùng thử ngay", "Dùng dữ liệu mẫu").

`scripts/build_sample_workspace.py` imports `data/sample` through the import pipeline once and
writes `{data_root}/sample/warehouse.duckdb`. Cloning copies that file into a new workspace, so a
demo workspace is ready in well under 5 seconds and holds the same catalog, rules and views as an
imported one.

The same script asks the sample conversations (`manifest.json` → `sampleConversations`) through
the real Q&A pipeline and writes `answers/` (stored plans) and `conversations.json` next to the
warehouse. Cloning copies `answers/`, so "Xem dữ liệu gốc" and follow-ups work on those answers;
backend stores the conversations for the demo user.
"""

from __future__ import annotations

import json
import os
import shutil
from pathlib import Path
from typing import Any, Literal

from pydantic import TypeAdapter

from shopilot.api.schemas import SampleConversation
from shopilot.db.connection import connect
from shopilot.products.groups import ALIASES_TABLE

CloneResult = Literal["cloned", "not_empty", "missing"]


_CONVERSATIONS = TypeAdapter(list[SampleConversation])


def sample_workspace_path(data_root: Path) -> Path:
    return data_root / "sample" / "warehouse.duckdb"


def sample_answers_path(data_root: Path) -> Path:
    """Stored plans of the sample conversations (`qa.service.AnswerStore` layout)."""
    return data_root / "sample" / "answers"


def sample_conversations_path(data_root: Path) -> Path:
    return data_root / "sample" / "conversations.json"


def sample_conversations(data_root: Path) -> list[dict[str, Any]]:
    """The pre-answered sample conversations (contract `SampleConversation`); [] when not built."""
    path = sample_conversations_path(data_root)
    if not path.exists():
        return []
    raw = path.read_text(encoding="utf-8")
    _CONVERSATIONS.validate_json(raw)  # a broken file fails the clone, not the chat page later
    loaded: list[dict[str, Any]] = json.loads(raw)
    return loaded


def has_user_tables(warehouse: Path) -> bool:
    """True when the workspace holds imported data (user tables, not the product alias table)."""
    if not warehouse.exists():
        return False
    connection = connect(warehouse, read_only=True)
    try:
        row = connection.execute(
            "SELECT count(*) FROM information_schema.tables "
            "WHERE table_schema = 'main' AND table_type = 'BASE TABLE' "
            f"AND table_name <> '{ALIASES_TABLE}'"
        ).fetchone()
    finally:
        connection.close()
    return row is not None and int(row[0]) > 0


def clone_sample(data_root: Path, warehouse: Path) -> CloneResult:
    """Copy the sample workspace into `warehouse`; the caller holds the workspace lock."""
    source = sample_workspace_path(data_root)
    if not source.exists():
        return "missing"
    if has_user_tables(warehouse):
        return "not_empty"
    warehouse.parent.mkdir(parents=True, exist_ok=True)
    partial = warehouse.with_name(warehouse.name + ".cloning")
    shutil.copyfile(source, partial)
    os.replace(partial, warehouse)
    wal = warehouse.with_name(warehouse.name + ".wal")
    if wal.exists():
        wal.unlink()
    answers = sample_answers_path(data_root)
    if answers.is_dir():
        shutil.copytree(answers, warehouse.parent / "answers", dirs_exist_ok=True)
    return "cloned"
