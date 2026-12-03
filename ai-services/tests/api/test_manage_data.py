"""Manage data API (F06): tables, first rows, batches, batch and workspace deletion."""

from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from shopilot.api.schemas import DataTable, ImportBatchSummary, RowSet
from shopilot.main import create_app

TOKEN = "test-internal-token"
HEADERS = {"X-Internal-Token": TOKEN}

ORDERS = "order_id,event_time,amount\n" + "\n".join(
    f"O{i},2026-08-{i + 1:02d},50000" for i in range(20)
)
LINES = "order_id,product,quantity,amount\n" + "\n".join(f"O{i},Trà sữa,1,50000" for i in range(20))
JULY = "order_id,event_time,amount\n" + "\n".join(
    f"J{i},2026-07-{i + 1:02d},30000" for i in range(5)
)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


async def upload(client: httpx.AsyncClient, base: str, files: list[tuple[str, str]]) -> str:
    response = await client.post(
        f"{base}/imports",
        headers=HEADERS,
        files=[("files", (name, body.encode(), "text/csv")) for name, body in files],
    )
    batch_id = str(response.json()["id"])
    batch = (await client.get(f"{base}/imports/{batch_id}", headers=HEADERS)).json()
    assert batch["status"] == "completed", batch
    return batch_id


async def workspace(tmp_path: Path) -> tuple[httpx.ASGITransport, str, str, str]:
    """Batch 1: orders + lines of 08/2026. Batch 2: more orders (07/2026), same table."""
    transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=tmp_path))
    base = f"/internal/v1/workspaces/{uuid4()}"
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        await client.put(base, headers=HEADERS)
        first = await upload(client, base, [("orders.csv", ORDERS), ("lines.csv", LINES)])
        second = await upload(client, base, [("orders-07.csv", JULY)])
    return transport, base, first, second


@pytest.mark.anyio
async def test_tables_rows_and_batches(tmp_path: Path) -> None:
    transport, base, first, second = await workspace(tmp_path)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        tables = (await client.get(f"{base}/tables", headers=HEADERS)).json()
        for table in tables:
            DataTable.model_validate(table)
        by_name = {t["name"]: t for t in tables}
        orders, lines = by_name["orders"], by_name["lines"]
        assert orders["rowCount"] == 25  # the second batch was appended (same columns)
        assert orders["dateRange"] == {"start": "2026-07-01", "end": "2026-08-20"}
        assert {c["name"]: (c["role"], c["dataType"]) for c in orders["columns"]}["amount"] == (
            "amount",
            "money",
        )
        # A line table takes its dates from its order table and links to it on the record id.
        assert lines["dateRange"] == {"start": "2026-08-01", "end": "2026-08-20"}
        assert lines["relationships"] == [
            {"column": "order_id", "toTableId": orders["id"], "toColumn": "order_id"}
        ]

        rows = await client.get(f"{base}/tables/{orders['id']}/rows?limit=3", headers=HEADERS)
        body = RowSet.model_validate(rows.json()).model_dump(by_alias=True, mode="json")
        assert [c["label"] for c in body["columns"]] == ["order_id", "event_time", "amount"]
        assert [c["format"] for c in body["columns"]][2] == "money"
        assert [r["c0"] for r in body["rows"]] == ["O0", "O1", "O2"]
        assert (await client.get(f"{base}/tables/nope/rows", headers=HEADERS)).status_code == 404
        too_many = await client.get(f"{base}/tables/{orders['id']}/rows?limit=51", headers=HEADERS)
        assert too_many.status_code == 400

        batches = (await client.get(f"{base}/imports", headers=HEADERS)).json()
        for batch in batches:
            ImportBatchSummary.model_validate(batch)
        assert [b["id"] for b in batches] == [second, first]  # newest first
        assert batches[1]["fileNames"] == ["orders.csv", "lines.csv"]


@pytest.mark.anyio
async def test_deleting_a_batch_removes_its_rows_and_empty_tables(tmp_path: Path) -> None:
    transport, base, first, second = await workspace(tmp_path)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        overview = f"{base}/overview?period=all"
        assert (await client.get(overview, headers=HEADERS)).json()["kpis"][0]["value"] == (
            20 * 50_000 + 5 * 30_000
        )
        deleted = await client.delete(f"{base}/imports/{second}", headers=HEADERS)
        assert deleted.status_code == 204
        assert (await client.get(overview, headers=HEADERS)).json()["kpis"][0]["value"] == (
            20 * 50_000
        )
        tables = {
            t["name"]: t for t in (await client.get(f"{base}/tables", headers=HEADERS)).json()
        }
        assert tables["orders"]["rowCount"] == 20

        assert (await client.delete(f"{base}/imports/{first}", headers=HEADERS)).status_code == 204
        assert (await client.get(f"{base}/tables", headers=HEADERS)).json() == []
        assert (await client.get(f"{base}/imports", headers=HEADERS)).json() == []
        assert (await client.get(f"{base}/status", headers=HEADERS)).json() == {"isEmpty": True}
        missing = await client.delete(f"{base}/imports/{first}", headers=HEADERS)
        assert missing.status_code == 404


@pytest.mark.anyio
async def test_deleting_the_workspace_removes_everything(tmp_path: Path) -> None:
    transport, base, _first, _second = await workspace(tmp_path)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        assert (await client.delete(base, headers=HEADERS)).status_code == 204
        assert not (tmp_path / "workspaces" / base.rsplit("/", 1)[1]).exists()
        assert (await client.get(f"{base}/tables", headers=HEADERS)).json() == []
        # The owner's workspace is recreated empty by the backend.
        assert (await client.put(base, headers=HEADERS)).status_code == 204
        assert (await client.get(f"{base}/status", headers=HEADERS)).json() == {"isEmpty": True}
        assert (await client.delete(base, headers=HEADERS)).status_code == 204  # idempotent


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("method", "path"),
    [("GET", "/tables"), ("GET", "/imports"), ("DELETE", "/imports/x"), ("DELETE", "")],
)
async def test_manage_data_requires_the_internal_token(
    tmp_path: Path, method: str, path: str
) -> None:
    transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=tmp_path))
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.request(method, f"/internal/v1/workspaces/{uuid4()}{path}")
    assert response.status_code == 401


# ── Deleting a batch restores the rows it overwrote (domains §4, ADR-0012) ──


def numbered_orders(numbers: range, amount: int, note: str | None = None) -> str:
    header = "order_id,event_time,amount" + (",note" if note is not None else "")
    return (
        header
        + "\n"
        + "\n".join(
            f"O{i},2026-03-{i % 28 + 1:02d},{amount}" + (f",{note}" if note is not None else "")
            for i in numbers
        )
    )


async def revenue(client: httpx.AsyncClient, base: str) -> object:
    response = await client.get(f"{base}/overview?period=all", headers=HEADERS)
    return response.json()["kpis"][0]["value"]


async def row_count(client: httpx.AsyncClient, base: str) -> int:
    tables = (await client.get(f"{base}/tables", headers=HEADERS)).json()
    return sum(int(table["rowCount"]) for table in tables)


async def empty_workspace(tmp_path: Path) -> tuple[httpx.ASGITransport, str]:
    transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=tmp_path))
    base = f"/internal/v1/workspaces/{uuid4()}"
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        await client.put(base, headers=HEADERS)
    return transport, base


@pytest.mark.anyio
async def test_deleting_an_overlapping_batch_restores_the_rows_it_overwrote(
    tmp_path: Path,
) -> None:
    transport, base = await empty_workspace(tmp_path)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        await upload(client, base, [("a.csv", numbered_orders(range(0, 30), 10_000))])
        # O20–O29 are overwritten at a new amount; O30–O39 are new.
        newer = await upload(client, base, [("b.csv", numbered_orders(range(20, 40), 20_000))])
        assert await revenue(client, base) == 20 * 10_000 + 20 * 20_000

        assert (await client.delete(f"{base}/imports/{newer}", headers=HEADERS)).status_code == 204
        assert await revenue(client, base) == 30 * 10_000
        assert await row_count(client, base) == 30


@pytest.mark.anyio
async def test_deleting_a_repeated_upload_keeps_the_first_one(tmp_path: Path) -> None:
    transport, base = await empty_workspace(tmp_path)
    body = numbered_orders(range(0, 10), 10_000)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        await upload(client, base, [("x.csv", body)])
        again = await upload(client, base, [("x.csv", body)])
        assert (await client.delete(f"{base}/imports/{again}", headers=HEADERS)).status_code == 204
        assert await row_count(client, base) == 10
        assert await revenue(client, base) == 10 * 10_000


@pytest.mark.anyio
async def test_overwrite_chains_restore_the_latest_remaining_version(tmp_path: Path) -> None:
    transport, base = await empty_workspace(tmp_path)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        first = await upload(client, base, [("a.csv", numbered_orders(range(0, 5), 10_000))])
        middle = await upload(client, base, [("b.csv", numbered_orders(range(0, 5), 20_000))])
        last = await upload(client, base, [("c.csv", numbered_orders(range(0, 5), 30_000))])

        # Deleting a version that is no longer current changes nothing visible.
        assert (await client.delete(f"{base}/imports/{middle}", headers=HEADERS)).status_code == 204
        assert await revenue(client, base) == 5 * 30_000
        # Deleting the current version brings back the newest remaining one (the first).
        assert (await client.delete(f"{base}/imports/{last}", headers=HEADERS)).status_code == 204
        assert await revenue(client, base) == 5 * 10_000
        assert await row_count(client, base) == 5

        assert (await client.delete(f"{base}/imports/{first}", headers=HEADERS)).status_code == 204
        assert (await client.get(f"{base}/tables", headers=HEADERS)).json() == []


@pytest.mark.anyio
async def test_deleting_an_overwritten_batch_never_brings_it_back(tmp_path: Path) -> None:
    transport, base = await empty_workspace(tmp_path)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        first = await upload(client, base, [("a.csv", numbered_orders(range(0, 5), 10_000))])
        newer = await upload(client, base, [("b.csv", numbered_orders(range(0, 5), 20_000))])
        assert (await client.delete(f"{base}/imports/{first}", headers=HEADERS)).status_code == 204
        assert await revenue(client, base) == 5 * 20_000
        assert (await client.delete(f"{base}/imports/{newer}", headers=HEADERS)).status_code == 204
        assert (await client.get(f"{base}/tables", headers=HEADERS)).json() == []


@pytest.mark.anyio
async def test_restores_rows_after_a_column_changed_type(tmp_path: Path) -> None:
    """`note` starts as a number, becomes text; kept versions follow the column's new type."""
    transport, base = await empty_workspace(tmp_path)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        await upload(client, base, [("a.csv", numbered_orders(range(0, 5), 10_000, "1"))])
        await upload(client, base, [("b.csv", numbered_orders(range(0, 5), 20_000, "2"))])
        third = await upload(client, base, [("c.csv", numbered_orders(range(0, 5), 30_000, "ghi"))])
        fourth = await upload(
            client, base, [("d.csv", numbered_orders(range(0, 5), 40_000, "chu"))]
        )
        assert (await client.delete(f"{base}/imports/{fourth}", headers=HEADERS)).status_code == 204
        assert await revenue(client, base) == 5 * 30_000
        assert (await client.delete(f"{base}/imports/{third}", headers=HEADERS)).status_code == 204
        assert await revenue(client, base) == 5 * 20_000
