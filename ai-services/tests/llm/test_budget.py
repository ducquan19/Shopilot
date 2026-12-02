from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace
from typing import Any, cast

import pytest
from openai import OpenAI
from pydantic import BaseModel

from shopilot.config import Settings
from shopilot.llm.budget import BudgetExhausted, TokenBudget
from shopilot.llm.client import (
    MAX_INPUT_CHARS,
    LLMBudgetExceeded,
    LLMError,
    OpenAIStructuredLLM,
)
from tests.conftest import LogLines

DAY = date(2026, 12, 2)


class Clock:
    def __init__(self) -> None:
        self.day = DAY

    def __call__(self) -> date:
        return self.day


def _budget_events(lines: LogLines) -> list[str]:
    return [str(line["state"]) for line in lines() if line.get("event") == "llm.budget"]


@pytest.mark.parametrize(
    ("used_before", "add", "raises_after", "events"),
    [
        (0, 100, False, []),
        (700, 150, False, ["warn_80"]),
        (850, 100, False, []),
        (950, 100, True, ["exhausted"]),
    ],
)
def test_budget_states(
    tmp_path: Path,
    log_lines: LogLines,
    used_before: int,
    add: int,
    raises_after: bool,
    events: list[str],
) -> None:
    path = tmp_path / "llm_usage.json"
    path.write_text(json.dumps({"date": DAY.isoformat(), "used": used_before}), encoding="utf-8")
    budget = TokenBudget(path, 1000, Clock())

    budget.check()
    budget.add(add)

    assert budget.used == used_before + add
    assert _budget_events(log_lines) == events
    if raises_after:
        with pytest.raises(BudgetExhausted):
            budget.check()
    else:
        budget.check()


def test_budget_warns_once_per_day(tmp_path: Path, log_lines: LogLines) -> None:
    budget = TokenBudget(tmp_path / "llm_usage.json", 1000, Clock())
    budget.add(810)
    budget.add(10)

    assert _budget_events(log_lines) == ["warn_80"]


def test_budget_resets_next_day(tmp_path: Path) -> None:
    clock = Clock()
    budget = TokenBudget(tmp_path / "llm_usage.json", 1000, clock)
    budget.add(1000)
    with pytest.raises(BudgetExhausted):
        budget.check()

    clock.day = DAY + timedelta(days=1)

    assert budget.used == 0
    budget.check()


def test_budget_persists_across_instances(tmp_path: Path) -> None:
    path = tmp_path / "llm_usage.json"
    TokenBudget(path, 1000, Clock()).add(400)

    assert TokenBudget(path, 1000, Clock()).used == 400


@pytest.mark.parametrize("content", [None, "not json", '{"date": 5}', '{"date": "x", "used": -3}'])
def test_budget_survives_bad_file(tmp_path: Path, content: str | None) -> None:
    path = tmp_path / "llm_usage.json"
    if content is not None:
        path.write_text(content, encoding="utf-8")

    budget = TokenBudget(path, 1000, Clock())

    assert budget.used == 0
    budget.check()


def test_budget_write_failure_does_not_raise(tmp_path: Path, log_lines: LogLines) -> None:
    budget = TokenBudget(tmp_path / "missing-dir" / "llm_usage.json", 1000, Clock())

    budget.add(10)

    assert budget.used == 10
    assert any(line.get("event") == "error" for line in log_lines())


# ── client ──


class Answer(BaseModel):
    text: str


class FakeResponses:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    def parse(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        return SimpleNamespace(
            usage=SimpleNamespace(input_tokens=30, output_tokens=20),
            output_parsed=Answer(text="ok"),
        )


def _client(tmp_path: Path, limit: int = 1000) -> tuple[OpenAIStructuredLLM, FakeResponses]:
    settings = Settings(
        internal_token="t",
        openai_api_key="k",
        openai_model_strong="strong-model",
        openai_model_fast="fast-model",
        data_root=str(tmp_path),
        llm_daily_token_budget=limit,
    )
    responses = FakeResponses()
    sdk = cast(OpenAI, SimpleNamespace(responses=responses))
    return OpenAIStructuredLLM(settings, sdk=sdk), responses


def _call(llm: OpenAIStructuredLLM, purpose: str = "qa_plan", text: str = "{}") -> Answer:
    return llm.structured(
        tier="strong", schema=Answer, instructions="i", input=text, purpose=purpose
    )


def test_client_counts_usage_in_the_writable_workspaces_volume(tmp_path: Path) -> None:
    """Only /data/workspaces is mounted writable in production (infra/docker-compose.prod.yml)."""
    (tmp_path / "workspaces").mkdir()
    llm, _ = _client(tmp_path)

    _call(llm)

    stored = json.loads((tmp_path / "workspaces" / ".llm_usage.json").read_text(encoding="utf-8"))
    assert stored["used"] == 50


def test_clients_in_one_process_share_one_budget(tmp_path: Path) -> None:
    """Role detection builds its own client per call; its tokens must count against Q&A's."""
    (tmp_path / "workspaces").mkdir()
    first, _ = _client(tmp_path, limit=100)
    second, _ = _client(tmp_path, limit=100)

    _call(first)
    _call(second)

    with pytest.raises(LLMBudgetExceeded):
        _call(first)


def test_client_rejects_over_budget_without_calling_openai(tmp_path: Path) -> None:
    llm, responses = _client(tmp_path, limit=50)
    _call(llm)

    with pytest.raises(LLMBudgetExceeded):
        _call(llm)
    assert len(responses.calls) == 1


@pytest.mark.parametrize(
    ("purpose", "cap"), [("qa_plan", 2000), ("qa_answer", 1500), ("column_role_detection", 2000)]
)
def test_client_passes_max_output_tokens(tmp_path: Path, purpose: str, cap: int) -> None:
    llm, responses = _client(tmp_path)

    _call(llm, purpose=purpose)

    assert responses.calls[0]["max_output_tokens"] == cap


def test_client_rejects_long_input(tmp_path: Path) -> None:
    llm, responses = _client(tmp_path)

    with pytest.raises(LLMError):
        _call(llm, text="x" * (MAX_INPUT_CHARS + 1))
    assert responses.calls == []


def test_truncated_output_is_an_llm_error(tmp_path: Path, log_lines: LogLines) -> None:
    """A reply cut by max_output_tokens fails JSON validation; callers must see LLMError."""
    llm, responses = _client(tmp_path)

    def truncated(**kwargs: Any) -> Any:
        responses.calls.append(kwargs)
        Answer.model_validate_json('{"text": "cut')

    responses.parse = truncated  # type: ignore[method-assign]

    with pytest.raises(LLMError):
        _call(llm)
    [line] = [line for line in log_lines() if line.get("event") == "llm.call"]
    assert line["ok"] is False
    assert line["error_type"] == "ValidationError"
