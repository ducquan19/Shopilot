"""Workspace rulebook API (F06, domains §4.1): list, change at once, delete."""

from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from shopilot.api.schemas import WorkspaceRule
from shopilot.main import create_app

TOKEN = "test-internal-token"
HEADERS = {"X-Internal-Token": TOKEN}
ORDERS = "order_id,event_time,amount\n" + "\n".join(
    f"O{i},2026-08-{i + 1:02d},65000" for i in range(20)
)
LINES = "order_id,product,quantity,amount\n" + "\n".join(f"O{i},Trà sữa,1,50000" for i in range(20))


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


async def fee_answered(tmp_path: Path) -> tuple[httpx.ASGITransport, str]:
    """Orders 15.000đ above their lines; the fee question answered "exclude"."""
    transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=tmp_path))
    base = f"/internal/v1/workspaces/{uuid4()}"
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        await client.put(base, headers=HEADERS)
        uploaded = await client.post(
            f"{base}/imports",
            headers=HEADERS,
            files=[
                ("files", ("orders.csv", ORDERS.encode(), "text/csv")),
                ("files", ("lines.csv", LINES.encode(), "text/csv")),
            ],
        )
        url = f"{base}/imports/{uploaded.json()['id']}"
        batch = (await client.get(url, headers=HEADERS)).json()
        [question] = batch["questions"]
        await client.post(
            f"{url}/confirm",
            headers=HEADERS,
            json={
                "tables": [
                    {
                        "stagedTableId": t["stagedTableId"],
                        "columns": [
                            {"name": c["name"], "role": c["detectedRole"]} for c in t["columns"]
                        ],
                    }
                    for t in batch["tables"]
                ],
                "answers": [{"questionId": question["id"], "option": "exclude"}],
            },
        )
    return transport, base


async def revenue(client: httpx.AsyncClient, base: str) -> int:
    body = (await client.get(f"{base}/overview?period=all", headers=HEADERS)).json()
    return int(body["kpis"][0]["value"])


@pytest.mark.anyio
async def test_list_change_at_once_and_delete(tmp_path: Path) -> None:
    transport, base = await fee_answered(tmp_path)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        [rule] = (await client.get(f"{base}/rules", headers=HEADERS)).json()
        WorkspaceRule.model_validate(rule)
        assert rule["type"] == "order_amount_gap"
        assert rule["subject"] == "Khoản 15.000đ ngoài tiền món của đơn (orders)"
        assert rule["option"] == "exclude"
        assert [o["value"] for o in rule["options"]] == ["exclude", "include"]
        assert rule["appliesTo"] == "immediately"
        assert rule["sourceFileName"] == "orders.csv"
        assert rule["updatedAt"] is None
        assert await revenue(client, base) == 20 * 50_000

        changed = await client.patch(
            f"{base}/rules/{rule['id']}", headers=HEADERS, json={"option": "include"}
        )
        assert changed.status_code == 200
        assert changed.json()["option"] == "include"
        assert changed.json()["updatedAt"] is not None
        assert await revenue(client, base) == 20 * 65_000  # takes effect at once

        invalid = await client.patch(
            f"{base}/rules/{rule['id']}", headers=HEADERS, json={"option": "keep"}
        )
        assert invalid.status_code == 400
        assert invalid.json()["code"] == "INVALID_ANSWER"

        await client.patch(
            f"{base}/rules/{rule['id']}", headers=HEADERS, json={"option": "exclude"}
        )
        deleted = await client.delete(f"{base}/rules/{rule['id']}", headers=HEADERS)
        assert deleted.status_code == 204
        assert (await client.get(f"{base}/rules", headers=HEADERS)).json() == []
        assert await revenue(client, base) == 20 * 65_000  # no rule: nothing excluded
        missing = await client.delete(f"{base}/rules/{rule['id']}", headers=HEADERS)
        assert missing.status_code == 404


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("method", "body", "status"),
    [("PATCH", {"option": "include"}, 404), ("PATCH", {}, 404), ("DELETE", None, 404)],
)
async def test_unknown_rules(tmp_path: Path, method: str, body: object, status: int) -> None:
    transport, base = await fee_answered(tmp_path)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.request(method, f"{base}/rules/nope", headers=HEADERS, json=body)
    assert response.status_code == status
    assert response.json()["code"] == "NOT_FOUND"


@pytest.mark.anyio
async def test_rules_require_the_internal_token(tmp_path: Path) -> None:
    transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=tmp_path))
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get(f"/internal/v1/workspaces/{uuid4()}/rules")
    assert response.status_code == 401
