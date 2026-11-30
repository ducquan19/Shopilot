from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from shopilot.api.schemas import Overview
from shopilot.main import create_app
from tests.qa.test_service import SALES, SALES_MODEL, build_warehouse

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
async def test_overview_endpoint_returns_a_contract_overview(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    build_warehouse(tmp_path / "workspaces" / workspace_id / "warehouse.duckdb", SALES, SALES_MODEL)
    response = await _get(
        tmp_path, f"/internal/v1/workspaces/{workspace_id}/overview?period=this_quarter"
    )
    assert response.status_code == 200
    body = response.json()
    Overview.model_validate(body)
    assert body["period"]["label"] == "quý này"
    assert body["kpis"][0]["value"] == 880_000


@pytest.mark.anyio
async def test_overview_defaults_to_last_month(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    build_warehouse(tmp_path / "workspaces" / workspace_id / "warehouse.duckdb", SALES, SALES_MODEL)
    response = await _get(tmp_path, f"/internal/v1/workspaces/{workspace_id}/overview")
    assert response.status_code == 200
    assert response.json()["period"]["label"] == "tháng vừa rồi"


@pytest.mark.anyio
async def test_overview_of_a_workspace_without_data(tmp_path: Path) -> None:
    response = await _get(tmp_path, f"/internal/v1/workspaces/{uuid4()}/overview")
    assert response.status_code == 200
    assert response.json()["monthlyRevenue"] == []


@pytest.mark.anyio
async def test_overview_rejects_an_unknown_period(tmp_path: Path) -> None:
    response = await _get(tmp_path, f"/internal/v1/workspaces/{uuid4()}/overview?period=decade")
    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"


@pytest.mark.anyio
async def test_overview_requires_the_internal_token(tmp_path: Path) -> None:
    response = await _get(tmp_path, f"/internal/v1/workspaces/{uuid4()}/overview", token=None)
    assert response.status_code == 401
