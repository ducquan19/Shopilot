from __future__ import annotations

import io
from pathlib import Path
from uuid import UUID, uuid4

import httpx
import pytest

from shopilot.main import create_app
from tests.observability.conftest import LogLines

TOKEN = "test-internal-token"
VALID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e"


async def _get(path: str, headers: dict[str, str], tmp_path: Path) -> httpx.Response:
    transport = httpx.ASGITransport(
        app=create_app(TOKEN, data_root=tmp_path), raise_app_exceptions=False
    )
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        return await client.get(path, headers={"X-Internal-Token": TOKEN, **headers})


def _http_lines(lines: LogLines) -> list[dict[str, object]]:
    return [line for line in lines() if line.get("event") == "http.request"]


@pytest.mark.anyio
async def test_request_id_valid_is_echoed(tmp_path: Path, log_lines: LogLines) -> None:
    response = await _get("/internal/health", {"X-Request-ID": VALID}, tmp_path)

    assert response.headers["X-Request-ID"] == VALID
    [line] = _http_lines(log_lines)
    assert line["request_id"] == VALID
    assert line["method"] == "GET"
    assert line["route"] == "/internal/health"
    assert line["status"] == 200
    assert isinstance(line["ms"], int)


@pytest.mark.anyio
@pytest.mark.parametrize("sent", ["abc", "x" * 10_000, f"{VALID} X-Evil: 1", ""])
async def test_request_id_invalid_is_replaced(
    sent: str, tmp_path: Path, raw_log: io.StringIO, log_lines: LogLines
) -> None:
    response = await _get("/internal/health", {"X-Request-ID": sent}, tmp_path)

    echoed = response.headers["X-Request-ID"]
    assert echoed != sent
    UUID(echoed)
    assert _http_lines(log_lines)[0]["request_id"] == echoed
    if sent:
        assert sent not in raw_log.getvalue()


@pytest.mark.anyio
async def test_request_id_generated_when_missing(tmp_path: Path) -> None:
    response = await _get("/internal/health", {}, tmp_path)

    UUID(response.headers["X-Request-ID"])


@pytest.mark.anyio
async def test_workspace_id_from_path(tmp_path: Path, log_lines: LogLines) -> None:
    workspace_id = str(uuid4())
    await _get(f"/internal/v1/workspaces/{workspace_id}/status", {}, tmp_path)

    [line] = _http_lines(log_lines)
    assert line["workspace_id"] == workspace_id
    assert line["route"] == "/internal/v1/workspaces/{workspaceId}/status"
