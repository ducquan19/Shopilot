"""An import is queryable as soon as it completes: RefreshCatalog builds the views (SHP-009)."""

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


@pytest.mark.anyio
async def test_imported_orders_and_lines_feed_the_overview(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    orders = "order_id,event_time,amount\n" + "\n".join(
        f"O{i},2026-08-{i + 1:02d},65000" for i in range(20)
    )
    lines = "order_id,product,quantity,amount\n" + "\n".join(
        f"O{i},{'Trà sữa' if i % 2 else 'Bánh'},1,50000" for i in range(20)
    )
    transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=tmp_path))
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        assert (
            await client.put(f"/internal/v1/workspaces/{workspace_id}", headers=HEADERS)
        ).status_code == 204
        uploaded = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports",
            headers=HEADERS,
            files=[
                ("files", ("orders.csv", orders.encode(), "text/csv")),
                ("files", ("lines.csv", lines.encode(), "text/csv")),
            ],
        )
        batch_url = f"/internal/v1/workspaces/{workspace_id}/imports/{uploaded.json()['id']}"
        batch = (await client.get(batch_url, headers=HEADERS)).json()
        # Each order is 15.000đ above its lines: the import asks, the answer becomes a rule.
        [question] = batch["questions"]
        assert question["type"] == "order_amount_gap"
        confirmed = await client.post(
            f"{batch_url}/confirm",
            headers=HEADERS,
            json={
                "tables": [
                    {
                        "stagedTableId": table["stagedTableId"],
                        "columns": [
                            {"name": column["name"], "role": column["detectedRole"]}
                            for column in table["columns"]
                        ],
                    }
                    for table in batch["tables"]
                ],
                "answers": [{"questionId": question["id"], "option": "exclude"}],
            },
        )
        assert confirmed.status_code == 202, confirmed.text
        assert (await client.get(batch_url, headers=HEADERS)).json()["status"] == "completed"
        overview = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/overview?period=all", headers=HEADERS
        )
    body = overview.json()
    kpis = {kpi["metric"]: kpi["value"] for kpi in body["kpis"]}
    # The 15.000đ fee is excluded (rule); products come from the lines (ADR-0006).
    assert kpis["revenue"] == 20 * 50_000
    assert kpis["order_count"] == 20
    assert kpis["units_sold"] == 20
    assert body["topProducts"] == [
        {"name": "Bánh", "revenue": 500_000},
        {"name": "Trà sữa", "revenue": 500_000},
    ]
