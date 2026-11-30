"""Product groups API (F05) and the import report's suggestion count."""

from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from shopilot.main import create_app

TOKEN = "test-internal-token"
HEADERS = {"X-Internal-Token": TOKEN}


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def csv(rows: list[str]) -> bytes:
    return ("order_id,event_time,product,amount\n" + "\n".join(rows) + "\n").encode()


async def imported(tmp_path: Path) -> tuple[httpx.AsyncClient, str]:
    """A workspace with two imported files; returns a new client for the test and the base URL."""
    workspace_id = str(uuid4())
    transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=tmp_path))
    base = f"/internal/v1/workspaces/{workspace_id}"
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        await setup(client, base)
    return httpx.AsyncClient(transport=transport, base_url="http://test"), base


async def setup(client: httpx.AsyncClient, base: str) -> None:
    await client.put(base, headers=HEADERS)
    store = [f"S{i},2026-08-0{i % 9 + 1},Trà sữa trân châu (L),40000" for i in range(6)]
    store += [f"C{i},2026-08-0{i % 9 + 1},Cà phê sữa (M),25000" for i in range(4)]
    online = [f"O{i},2026-08-1{i},tra sua tran chau size L,40000" for i in range(3)]
    online += ["O9,2026-08-19,ca phe sua size M,25000", "O8,2026-08-18,Cà phê sữa (M),25000"]
    uploaded = await client.post(
        f"{base}/imports",
        headers=HEADERS,
        files=[
            ("files", ("cua-hang.csv", csv(store), "text/csv")),
            ("files", ("online.csv", csv(online), "text/csv")),
        ],
    )
    batch = (await client.get(f"{base}/imports/{uploaded.json()['id']}", headers=HEADERS)).json()
    assert batch["status"] == "completed", batch
    assert batch["report"]["productGroupSuggestions"] == 2


@pytest.mark.anyio
async def test_accept_with_a_removed_name_then_undo(tmp_path: Path) -> None:
    client, base = await imported(tmp_path)
    async with client:
        groups = (
            await client.get(f"{base}/product-groups?status=suggested", headers=HEADERS)
        ).json()
        tea = next(g for g in groups if g["displayName"] == "Trà sữa trân châu (L)")
        assert tea["confidence"] == 0.85
        assert {m["name"] for m in tea["members"]} == {
            "Trà sữa trân châu (L)",
            "tra sua tran chau size L",
        }
        accepted = await client.post(
            f"{base}/product-groups/{tea['id']}/accept", headers=HEADERS, json={}
        )
        assert accepted.status_code == 200
        assert accepted.json()["status"] == "confirmed"

        top = (await client.get(f"{base}/overview?period=all", headers=HEADERS)).json()
        assert top["topProducts"][0] == {"name": "Trà sữa trân châu (L)", "revenue": 9 * 40_000}

        again = await client.post(f"{base}/product-groups/{tea['id']}/accept", headers=HEADERS)
        assert again.status_code == 409
        assert again.json()["code"] == "INVALID_GROUP_STATUS"

        undone = await client.delete(f"{base}/product-groups/{tea['id']}", headers=HEADERS)
        assert undone.status_code == 204
        top = (await client.get(f"{base}/overview?period=all", headers=HEADERS)).json()
        assert {"name": "tra sua tran chau size L", "revenue": 3 * 40_000} in top["topProducts"]
        missing = await client.delete(f"{base}/product-groups/{tea['id']}", headers=HEADERS)
        assert missing.status_code == 404


@pytest.mark.anyio
async def test_removing_names_down_to_one_rejects_and_reject_is_listed(tmp_path: Path) -> None:
    client, base = await imported(tmp_path)
    async with client:
        groups = (await client.get(f"{base}/product-groups", headers=HEADERS)).json()
        coffee = next(g for g in groups if g["displayName"] == "Cà phê sữa (M)")
        odd = next(m["id"] for m in coffee["members"] if m["name"] == "ca phe sua size M")
        accepted = await client.post(
            f"{base}/product-groups/{coffee['id']}/accept",
            headers=HEADERS,
            json={"excludeMemberIds": [odd]},
        )
        assert accepted.json()["status"] == "rejected"
        tea = next(g for g in groups if g["displayName"] == "Trà sữa trân châu (L)")
        rejected = await client.post(f"{base}/product-groups/{tea['id']}/reject", headers=HEADERS)
        assert rejected.json()["status"] == "rejected"
        listed = (
            await client.get(f"{base}/product-groups?status=rejected", headers=HEADERS)
        ).json()
        assert len(listed) == 2


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("method", "path", "body", "status", "code"),
    [
        ("GET", "/product-groups?status=maybe", None, 400, "VALIDATION_ERROR"),
        ("POST", "/product-groups/nope/accept", {}, 404, "NOT_FOUND"),
        ("POST", "/product-groups/nope/reject", None, 404, "NOT_FOUND"),
        ("POST", "/product-groups/nope/accept", {"excludeMemberIds": "x"}, 400, "VALIDATION_ERROR"),
    ],
)
async def test_product_group_errors(
    tmp_path: Path, method: str, path: str, body: object, status: int, code: str
) -> None:
    client, base = await imported(tmp_path)
    async with client:
        response = await client.request(method, f"{base}{path}", headers=HEADERS, json=body)
    assert response.status_code == status
    assert response.json()["code"] == code


@pytest.mark.anyio
async def test_product_groups_require_the_internal_token(tmp_path: Path) -> None:
    transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=tmp_path))
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get(f"/internal/v1/workspaces/{uuid4()}/product-groups")
    assert response.status_code == 401


@pytest.mark.anyio
async def test_a_workspace_with_only_confirmed_groups_left_is_empty(tmp_path: Path) -> None:
    client, base = await imported(tmp_path)
    async with client:
        groups = (await client.get(f"{base}/product-groups", headers=HEADERS)).json()
        await client.post(f"{base}/product-groups/{groups[0]['id']}/accept", headers=HEADERS)
        for batch in (await client.get(f"{base}/imports", headers=HEADERS)).json():
            await client.delete(f"{base}/imports/{batch['id']}", headers=HEADERS)
        status = (await client.get(f"{base}/status", headers=HEADERS)).json()
        cloned = await client.post(f"{base}/clone-sample", headers=HEADERS)
    assert status == {"isEmpty": True}
    assert cloned.status_code != 409  # no sample built in tests: 500, but not "not empty"
