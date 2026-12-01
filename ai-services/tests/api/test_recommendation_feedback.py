from datetime import date
from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from shopilot.db.connection import connect
from shopilot.main import create_app
from shopilot.semantic.views import build_views
from tests.recommendations.test_signals import MODEL, Data

TOKEN = "test-internal-token"
HEADERS = {"X-Internal-Token": TOKEN}


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def rising_workspace(tmp_path: Path) -> tuple[str, Path]:
    workspace_id = str(uuid4())
    data = Data().add(date(2026, 7, 10), "Mới", 1_000_000).add(date(2026, 8, 10), "Mới", 1_300_000)
    path = data.build(tmp_path / "workspaces" / workspace_id / "warehouse.duckdb")
    return workspace_id, path


def client(tmp_path: Path) -> httpx.AsyncClient:
    transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=tmp_path))
    return httpx.AsyncClient(transport=transport, base_url="http://test")


@pytest.mark.anyio
async def test_not_relevant_hides_the_card_until_its_signal_changes(tmp_path: Path) -> None:
    workspace_id, path = rising_workspace(tmp_path)
    base = f"/internal/v1/workspaces/{workspace_id}"
    async with client(tmp_path) as http:
        [item] = (await http.get(f"{base}/recommendations?horizon=month", headers=HEADERS)).json()[
            "items"
        ]
        saved = await http.put(
            f"{base}/recommendations/{item['id']}/feedback",
            headers=HEADERS,
            json={"value": "not_relevant"},
        )
        assert saved.status_code == 204
        hidden = (await http.get(f"{base}/recommendations?horizon=month", headers=HEADERS)).json()
        assert hidden["items"] == []
        assert hidden["emptyReason"] == "Bạn đã đánh dấu Không phù hợp cho tất cả đề xuất hiện có."
        overview = (await http.get(f"{base}/overview", headers=HEADERS)).json()
        assert overview["topRecommendations"] == []

        # More sales of "Mới" in 08/2026: the evidence changes, so the card is shown again.
        connection = connect(path)
        connection.execute(
            "INSERT INTO t_sales VALUES (99999, 'X', DATE '2026-08-20', 'Cửa hàng', 'Mới', 1, "
            "500000, 'completed', NULL)"
        )
        build_views(connection, MODEL)
        connection.close()
        shown = (await http.get(f"{base}/recommendations?horizon=month", headers=HEADERS)).json()
    assert [(i["id"], i["feedback"]) for i in shown["items"]] == [(item["id"], None)]


@pytest.mark.anyio
async def test_useful_is_returned_with_the_card(tmp_path: Path) -> None:
    workspace_id, _path = rising_workspace(tmp_path)
    base = f"/internal/v1/workspaces/{workspace_id}"
    async with client(tmp_path) as http:
        [item] = (await http.get(f"{base}/recommendations?horizon=month", headers=HEADERS)).json()[
            "items"
        ]
        await http.put(
            f"{base}/recommendations/{item['id']}/feedback",
            headers=HEADERS,
            json={"value": "useful"},
        )
        [again] = (await http.get(f"{base}/recommendations?horizon=month", headers=HEADERS)).json()[
            "items"
        ]
    assert again["feedback"] == "useful"


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("recommendation_id", "body", "status", "code"),
    [
        ("month-product_rising-unknown", {"value": "useful"}, 404, "NOT_FOUND"),
        ("week-x", {"value": "useful"}, 404, "NOT_FOUND"),
        ("month-product_rising-unknown", {"value": "great"}, 400, "VALIDATION_ERROR"),
        ("month-product_rising-unknown", {}, 400, "VALIDATION_ERROR"),
    ],
)
async def test_feedback_errors(
    tmp_path: Path, recommendation_id: str, body: dict[str, str], status: int, code: str
) -> None:
    workspace_id, _path = rising_workspace(tmp_path)
    async with client(tmp_path) as http:
        response = await http.put(
            f"/internal/v1/workspaces/{workspace_id}/recommendations/{recommendation_id}/feedback",
            headers=HEADERS,
            json=body,
        )
    assert response.status_code == status
    assert response.json()["code"] == code


@pytest.mark.anyio
async def test_feedback_requires_the_internal_token(tmp_path: Path) -> None:
    async with client(tmp_path) as http:
        response = await http.put(
            f"/internal/v1/workspaces/{uuid4()}/recommendations/x/feedback",
            json={"value": "useful"},
        )
    assert response.status_code == 401
