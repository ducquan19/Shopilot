import httpx
import pytest

from shopilot.config import get_settings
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
