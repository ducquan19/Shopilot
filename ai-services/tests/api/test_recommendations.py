from datetime import date
from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from shopilot.api.schemas import RecommendationList
from shopilot.main import create_app
from tests.recommendations.test_signals import Data

TOKEN = "test-internal-token"


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


async def _get(tmp_path: Path, path: str, token: str | None = TOKEN) -> httpx.Response:
    app = create_app(TOKEN, data_root=tmp_path)
    headers = {"X-Internal-Token": token} if token else {}
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        return await client.get(path, headers=headers)


@pytest.mark.anyio
async def test_recommendations_endpoint_returns_a_contract_list(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    data = Data().add(date(2026, 7, 10), "Mới", 1_000_000).add(date(2026, 8, 10), "Mới", 1_300_000)
    data.build(tmp_path / "workspaces" / workspace_id / "warehouse.duckdb")
    response = await _get(
        tmp_path, f"/internal/v1/workspaces/{workspace_id}/recommendations?horizon=month"
    )
    assert response.status_code == 200
    body = response.json()
    RecommendationList.model_validate(body)
    assert body["dataEndsAt"] == "2026-09-05"
    assert [item["signal"] for item in body["items"]] == ["product_rising"]

    overview = await _get(tmp_path, f"/internal/v1/workspaces/{workspace_id}/overview")
    assert overview.json()["topRecommendations"] == body["items"]


@pytest.mark.anyio
async def test_recommendations_of_a_workspace_without_data(tmp_path: Path) -> None:
    response = await _get(
        tmp_path, f"/internal/v1/workspaces/{uuid4()}/recommendations?horizon=year"
    )
    assert response.status_code == 200
    body = response.json()
    assert body["available"] is False
    assert body["dataEndsAt"] is None


@pytest.mark.anyio
@pytest.mark.parametrize("query", ["", "?horizon=week"])
async def test_recommendations_require_a_valid_horizon(tmp_path: Path, query: str) -> None:
    response = await _get(tmp_path, f"/internal/v1/workspaces/{uuid4()}/recommendations{query}")
    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"


@pytest.mark.anyio
async def test_recommendations_require_the_internal_token(tmp_path: Path) -> None:
    response = await _get(
        tmp_path, f"/internal/v1/workspaces/{uuid4()}/recommendations?horizon=day", token=None
    )
    assert response.status_code == 401
