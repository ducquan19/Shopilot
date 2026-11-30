"""A scripted stand-in for the LLM (AGENTS.md: LLM calls are mocked in tests)."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, TypeVar, cast

from pydantic import BaseModel

from shopilot.llm.client import LLMError, Tier
from shopilot.qa.answer_text import AnswerDraft
from shopilot.qa.plan import QueryPlan

SchemaT = TypeVar("SchemaT", bound=BaseModel)
Reply = dict[str, Any] | Exception | Callable[[str], dict[str, Any]]


def plan(**fields: Any) -> dict[str, Any]:
    """A plan with every field present (Structured Outputs fill them all)."""
    base: dict[str, Any] = {
        "intent": "metric_query",
        "metrics": ["revenue"],
        "time": None,
        "compare_time": None,
        "group_by": [],
        "filters": [],
        "sort": None,
        "limit": None,
        "forecast": False,
        "custom_sql": None,
    }
    base.update(fields)
    return base


def time(kind: str, label: str, **fields: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "kind": kind,
        "label": label,
        "month": None,
        "quarter": None,
        "year": None,
        "n": None,
        "day": None,
        "start": None,
        "end": None,
    }
    base.update(fields)
    return base


class FakeLLM:
    def __init__(self, plans: list[Reply], answers: list[Reply] | None = None) -> None:
        self.plans = list(plans)
        self.answers = list(answers or [])
        self.calls: list[tuple[str, str]] = []

    def structured(
        self, *, tier: Tier, schema: type[SchemaT], instructions: str, input: str, purpose: str
    ) -> SchemaT:
        self.calls.append((purpose, input))
        queue = self.plans if schema is QueryPlan else self.answers
        if schema not in (QueryPlan, AnswerDraft):
            raise AssertionError(f"unexpected schema {schema}")
        if not queue:
            raise LLMError("no scripted reply")
        reply = queue.pop(0)
        if isinstance(reply, Exception):
            raise reply
        data = reply(input) if callable(reply) else reply
        return cast(SchemaT, schema.model_validate(data))
