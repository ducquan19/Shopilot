from pathlib import Path

import httpx
import pytest

from shopilot.config import get_settings
from shopilot.db.connection import connect
from shopilot.main import create_app


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def test_settings_ignore_variables_for_other_services(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("INTERNAL_TOKEN", "test-internal-token")
    monkeypatch.setenv("DATABASE_URL", "postgresql://example.invalid/shopilot")

    settings = get_settings()

    assert settings.internal_token == "test-internal-token"


@pytest.mark.anyio
async def test_health_requires_internal_token() -> None:
    transport = httpx.ASGITransport(app=create_app("test-internal-token"))
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response: httpx.Response = await client.get("/internal/health")

    assert response.status_code == 401
    assert response.json() == {
        "code": "UNAUTHORIZED",
        "message": "Yêu cầu nội bộ không được phép",
    }


@pytest.mark.anyio
async def test_health_accepts_internal_token() -> None:
    transport = httpx.ASGITransport(app=create_app("test-internal-token"))
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response: httpx.Response = await client.get(
            "/internal/health", headers={"X-Internal-Token": "test-internal-token"}
        )

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.anyio
async def test_workspace_initialization_requires_internal_token(tmp_path: Path) -> None:
    transport = httpx.ASGITransport(app=create_app("test-internal-token", tmp_path))
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response: httpx.Response = await client.put(
            "/internal/v1/workspaces/7fc4e671-e04f-4b89-a04a-2c402ca9f04d"
        )

    assert response.status_code == 401
    assert response.json() == {
        "code": "UNAUTHORIZED",
        "message": "Yêu cầu nội bộ không được phép",
    }
    assert not (tmp_path / "workspaces").exists()


@pytest.mark.anyio
async def test_workspace_initialization_creates_store_idempotently(tmp_path: Path) -> None:
    workspace_id = "7fc4e671-e04f-4b89-a04a-2c402ca9f04d"
    database_path = tmp_path / "workspaces" / workspace_id / "warehouse.duckdb"
    transport = httpx.ASGITransport(app=create_app("test-internal-token", tmp_path))
    headers = {"X-Internal-Token": "test-internal-token"}

    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        first: httpx.Response = await client.put(
            f"/internal/v1/workspaces/{workspace_id}", headers=headers
        )
    assert first.status_code == 204
    assert database_path.is_file()

    connection = connect(database_path)
    try:
        connection.execute("CREATE TABLE initialization_marker (value INTEGER)")
        connection.execute("INSERT INTO initialization_marker VALUES (1)")
    finally:
        connection.close()

    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        second: httpx.Response = await client.put(
            f"/internal/v1/workspaces/{workspace_id}", headers=headers
        )
    assert second.status_code == 204

    connection = connect(database_path, read_only=True)
    try:
        result = connection.execute("SELECT value FROM initialization_marker").fetchone()
    finally:
        connection.close()
    assert result == (1,)


@pytest.mark.anyio
async def test_workspace_status_requires_internal_token(tmp_path: Path) -> None:
    workspace_id = "7fc4e671-e04f-4b89-a04a-2c402ca9f04d"
    transport = httpx.ASGITransport(app=create_app("test-internal-token", tmp_path))

    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response: httpx.Response = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/status"
        )

    assert response.status_code == 401
    assert not (tmp_path / "workspaces").exists()


@pytest.mark.anyio
async def test_workspace_status_does_not_treat_missing_store_as_empty(tmp_path: Path) -> None:
    workspace_id = "7fc4e671-e04f-4b89-a04a-2c402ca9f04d"
    transport = httpx.ASGITransport(
        app=create_app("test-internal-token", tmp_path), raise_app_exceptions=False
    )
    headers = {"X-Internal-Token": "test-internal-token"}

    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response: httpx.Response = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/status", headers=headers
        )

    assert response.status_code == 500
    assert response.text != '{"isEmpty":true}'


@pytest.mark.anyio
async def test_workspace_status_reads_committed_duckdb_tables(tmp_path: Path) -> None:
    workspace_id = "7fc4e671-e04f-4b89-a04a-2c402ca9f04d"
    database_path = tmp_path / "workspaces" / workspace_id / "warehouse.duckdb"
    transport = httpx.ASGITransport(app=create_app("test-internal-token", tmp_path))
    headers = {"X-Internal-Token": "test-internal-token"}

    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        initialized: httpx.Response = await client.put(
            f"/internal/v1/workspaces/{workspace_id}", headers=headers
        )

    assert initialized.status_code == 204

    connection = connect(database_path)
    try:
        connection.execute("CREATE SCHEMA meta")
        connection.execute("CREATE TABLE meta.import_batches (id VARCHAR)")
        connection.execute("CREATE VIEW v_tx AS SELECT 1 AS value")
    finally:
        connection.close()

    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        empty: httpx.Response = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/status", headers=headers
        )

    assert empty.status_code == 200
    assert empty.json() == {"isEmpty": True}

    connection = connect(database_path)
    try:
        connection.execute("CREATE TABLE sales_2026 (value INTEGER)")
        connection.execute("INSERT INTO sales_2026 VALUES (1)")
    finally:
        connection.close()

    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        non_empty: httpx.Response = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/status", headers=headers
        )

    assert non_empty.status_code == 200
    assert non_empty.json() == {"isEmpty": False}
