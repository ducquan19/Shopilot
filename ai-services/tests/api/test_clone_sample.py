"""POST /internal/v1/workspaces/{id}/clone-sample (F02 "Dùng thử ngay")."""

import json
import time
from pathlib import Path
from typing import Any
from uuid import uuid4

import httpx
import pytest

from shopilot.main import create_app
from shopilot.workspace.sample import (
    sample_answers_path,
    sample_conversations_path,
    sample_workspace_path,
)
from tests.recommendations.test_signals import Data

TOKEN = "test-internal-token"
HEADERS = {"X-Internal-Token": TOKEN}


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def client(tmp_path: Path) -> httpx.AsyncClient:
    transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=tmp_path))
    return httpx.AsyncClient(transport=transport, base_url="http://test")


@pytest.mark.anyio
async def test_clone_fills_a_new_workspace_with_the_sample(tmp_path: Path) -> None:
    Data().build(sample_workspace_path(tmp_path))
    base = f"/internal/v1/workspaces/{uuid4()}"
    async with client(tmp_path) as http:
        assert (await http.put(base, headers=HEADERS)).status_code == 204
        started = time.perf_counter()
        cloned = await http.post(f"{base}/clone-sample", headers=HEADERS)
        assert time.perf_counter() - started < 5
        assert cloned.status_code == 201
        status = (await http.get(f"{base}/status", headers=HEADERS)).json()
        assert status == {"isEmpty": False}
        overview = (await http.get(f"{base}/overview?period=all", headers=HEADERS)).json()
        assert overview["kpis"][0]["value"] == 6 * 97 * 100_000  # 6 products × 97 days

        again = await http.post(f"{base}/clone-sample", headers=HEADERS)
    assert again.status_code == 409
    assert again.json()["code"] == "WORKSPACE_NOT_EMPTY"


SAMPLE_CONVERSATIONS: list[dict[str, Any]] = [
    {
        "title": "Doanh thu tháng 8/2026?",
        "messages": [
            {
                "question": "Doanh thu tháng 8/2026?",
                "answer": {
                    "answerId": "sample-answer-1",
                    "kind": "answer",
                    "text": "Doanh thu tháng 8/2026 là 58.200.000đ.",
                    "isEstimate": False,
                    "visual": None,
                    "anchor": None,
                    "trace": None,
                    "availableData": [],
                    "followups": [],
                },
            }
        ],
    }
]


@pytest.mark.anyio
async def test_clone_returns_the_sample_conversations_and_copies_their_answers(
    tmp_path: Path,
) -> None:
    Data().build(sample_workspace_path(tmp_path))
    answers = sample_answers_path(tmp_path)
    answers.mkdir()
    (answers / "sample-answer-1.json").write_text('{"plan": {"metric": "revenue"}}', "utf-8")
    sample_conversations_path(tmp_path).write_text(
        json.dumps(SAMPLE_CONVERSATIONS, ensure_ascii=False), "utf-8"
    )
    workspace_id = uuid4()
    base = f"/internal/v1/workspaces/{workspace_id}"
    async with client(tmp_path) as http:
        await http.put(base, headers=HEADERS)
        cloned = await http.post(f"{base}/clone-sample", headers=HEADERS)
    assert cloned.status_code == 201
    assert cloned.json() == SAMPLE_CONVERSATIONS
    copied = tmp_path / "workspaces" / str(workspace_id) / "answers" / "sample-answer-1.json"
    assert json.loads(copied.read_text("utf-8")) == {"plan": {"metric": "revenue"}}


@pytest.mark.anyio
async def test_clone_of_a_sample_without_conversations_returns_an_empty_list(
    tmp_path: Path,
) -> None:
    Data().build(sample_workspace_path(tmp_path))
    async with client(tmp_path) as http:
        base = f"/internal/v1/workspaces/{uuid4()}"
        await http.put(base, headers=HEADERS)
        cloned = await http.post(f"{base}/clone-sample", headers=HEADERS)
    assert cloned.status_code == 201
    assert cloned.json() == []


@pytest.mark.anyio
async def test_clone_without_a_built_sample_is_an_internal_error(tmp_path: Path) -> None:
    async with client(tmp_path) as http:
        response = await http.post(
            f"/internal/v1/workspaces/{uuid4()}/clone-sample", headers=HEADERS
        )
    assert response.status_code == 500
    assert response.json()["code"] == "INTERNAL_ERROR"


@pytest.mark.anyio
async def test_clone_requires_the_internal_token(tmp_path: Path) -> None:
    async with client(tmp_path) as http:
        response = await http.post(f"/internal/v1/workspaces/{uuid4()}/clone-sample")
    assert response.status_code == 401
