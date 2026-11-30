"""Recommendation feedback (F12): "Hữu ích" / "Không phù hợp".

A recommendation marked `not_relevant` is not shown again until its signal changes
(`specs/domains.md` §9). The signal is identified by the recommendation id (horizon, signal and
product/channel) and "changed" means its evidence numbers differ from when the user answered.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal

import duckdb

from shopilot.db.connection import DuckDBConnection
from shopilot.db.sandbox import SandboxError, run_query

FeedbackValue = Literal["useful", "not_relevant"]
FEEDBACK_VALUES: tuple[FeedbackValue, ...] = ("useful", "not_relevant")
FEEDBACK_TABLE = "meta.recommendation_feedback"


@dataclass(frozen=True)
class Feedback:
    value: FeedbackValue
    fingerprint: str


def parse_feedback(value: object) -> FeedbackValue | None:
    for item in FEEDBACK_VALUES:
        if item == value:
            return item
    return None


def signal_fingerprint(item: Mapping[str, Any]) -> str:
    """The evidence numbers of a recommendation: they change when its signal changes."""
    evidence: Sequence[Mapping[str, Any]] = item.get("evidence", [])
    values = [[str(e.get("label")), e.get("value")] for e in evidence]
    return hashlib.sha256(json.dumps(values, ensure_ascii=False).encode("utf-8")).hexdigest()


def save_feedback(
    connection: DuckDBConnection, recommendation_id: str, value: FeedbackValue, fingerprint: str
) -> None:
    connection.execute("CREATE SCHEMA IF NOT EXISTS meta")
    connection.execute(
        f"CREATE TABLE IF NOT EXISTS {FEEDBACK_TABLE} (recommendation_id VARCHAR PRIMARY KEY, "
        "value VARCHAR NOT NULL, fingerprint VARCHAR NOT NULL, updated_at TIMESTAMPTZ NOT NULL)"
    )
    connection.execute(
        f"INSERT INTO {FEEDBACK_TABLE} VALUES (?, ?, ?, now()) "
        "ON CONFLICT (recommendation_id) DO UPDATE SET value = excluded.value, "
        "fingerprint = excluded.fingerprint, updated_at = excluded.updated_at",
        [recommendation_id, value, fingerprint],
    )


def load_feedback(connection: duckdb.DuckDBPyConnection) -> dict[str, Feedback]:
    """Feedback by recommendation id; empty when nobody has answered yet."""
    try:
        rows = run_query(
            connection,
            f"SELECT recommendation_id, value, fingerprint FROM {FEEDBACK_TABLE}",
            max_rows=10_000,
        ).rows
    except SandboxError:
        return {}
    feedback: dict[str, Feedback] = {}
    for recommendation_id, value, fingerprint in rows:
        parsed = parse_feedback(value)
        if parsed is not None:
            feedback[str(recommendation_id)] = Feedback(parsed, str(fingerprint))
    return feedback


def apply_feedback(
    items: Sequence[dict[str, Any]], feedback: Mapping[str, Feedback]
) -> list[dict[str, Any]]:
    """Hide `not_relevant` items whose signal is unchanged; show the answer on the others."""
    shown: list[dict[str, Any]] = []
    for item in items:
        answer = feedback.get(str(item["id"]))
        unchanged = answer is not None and answer.fingerprint == signal_fingerprint(item)
        if answer is not None and unchanged and answer.value == "not_relevant":
            continue
        shown.append({**item, "feedback": answer.value if answer and unchanged else None})
    return shown
