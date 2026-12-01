from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from shopilot.api.schemas import AnswerModel
from shopilot.main import create_app
from tests.qa.fake_llm import FakeLLM, plan, time
from tests.qa.test_service import SALES, SALES_MODEL, build_warehouse

TOKEN = "test-internal-token"


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.mark.anyio
async def test_answers_endpoint_returns_a_contract_answer(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    build_warehouse(tmp_path / "workspaces" / workspace_id / "warehouse.duckdb", SALES, SALES_MODEL)
    llm = FakeLLM(
        [plan(time=time("last_month", "tháng vừa rồi"))],
        [{"text": "Doanh thu tháng vừa rồi là 510.000đ.", "followups": ["Doanh thu tháng 2?"]}],
    )
    app = create_app(TOKEN, data_root=tmp_path, llm=llm)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/answers",
            headers={"X-Internal-Token": TOKEN},
            json={"question": "Tổng doanh thu tháng vừa rồi là bao nhiêu?", "history": []},
        )
    assert response.status_code == 200
    body = response.json()
    AnswerModel.model_validate(body)
    assert body["kind"] == "answer"
    assert body["text"] == "Doanh thu tháng vừa rồi là 510.000đ."
    assert body["trace"]["sql"].startswith("SELECT")
    assert (
        tmp_path / "workspaces" / workspace_id / "answers" / f"{body['answerId']}.json"
    ).exists()


@pytest.mark.anyio
async def test_answers_endpoint_never_fails_with_5xx(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    build_warehouse(tmp_path / "workspaces" / workspace_id / "warehouse.duckdb", SALES, SALES_MODEL)
    app = create_app(TOKEN, data_root=tmp_path, llm=FakeLLM([]))
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/answers",
            headers={"X-Internal-Token": TOKEN},
            json={"question": "Doanh thu?", "history": []},
        )
    assert response.status_code == 200
    assert response.json()["kind"] == "error"
    assert response.json()["text"] == "Có lỗi, vui lòng thử lại"


@pytest.mark.anyio
async def test_answers_endpoint_requires_the_internal_token(tmp_path: Path) -> None:
    app = create_app(TOKEN, data_root=tmp_path, llm=FakeLLM([]))
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            f"/internal/v1/workspaces/{uuid4()}/answers",
            json={"question": "Doanh thu?", "history": []},
        )
    assert response.status_code == 401


@pytest.mark.anyio
async def test_answers_endpoint_validates_the_request(tmp_path: Path) -> None:
    app = create_app(TOKEN, data_root=tmp_path, llm=FakeLLM([]))
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            f"/internal/v1/workspaces/{uuid4()}/answers",
            headers={"X-Internal-Token": TOKEN},
            json={"question": "x" * 501, "history": []},
        )
    assert response.status_code == 422


@pytest.mark.anyio
async def test_source_rows_endpoint(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    build_warehouse(tmp_path / "workspaces" / workspace_id / "warehouse.duckdb", SALES, SALES_MODEL)
    llm = FakeLLM(
        [plan(time=time("last_month", "tháng vừa rồi"))],
        [{"text": "Doanh thu tháng vừa rồi là 510.000đ.", "followups": []}],
    )
    app = create_app(TOKEN, data_root=tmp_path, llm=llm)
    transport = httpx.ASGITransport(app=app)
    headers = {"X-Internal-Token": TOKEN}
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        answer = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/answers",
            headers=headers,
            json={"question": "Doanh thu tháng vừa rồi?", "history": []},
        )
        answer_id = answer.json()["answerId"]
        rows = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/answers/{answer_id}/source-rows",
            headers=headers,
        )
        missing = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/answers/unknown/source-rows",
            headers=headers,
        )
        unauthorized = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/answers/{answer_id}/source-rows"
        )
    assert rows.status_code == 200
    body = rows.json()
    assert len(body["rows"]) == 4
    assert body["rows"][0]["order_amount"] == 300000
    assert missing.status_code == 404
    assert missing.json()["code"] == "NOT_FOUND"
    assert unauthorized.status_code == 401


@pytest.mark.anyio
async def test_chat_suggestions_are_the_four_starter_questions(tmp_path: Path) -> None:
    app = create_app(TOKEN, data_root=tmp_path, llm=FakeLLM([]))
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get(
            f"/internal/v1/workspaces/{uuid4()}/chat/suggestions",
            headers={"X-Internal-Token": TOKEN},
        )
    assert response.status_code == 200
    assert response.json() == [
        "Tổng doanh thu tháng vừa rồi là bao nhiêu?",
        "Doanh thu tháng 2 là bao nhiêu?",
        "Top 5 sản phẩm bán chạy quý này?",
        "Ngày nào trong tuần bán được nhiều nhất?",
    ]
