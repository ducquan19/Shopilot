from collections.abc import Callable
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, cast
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import httpx
import pytest

from shopilot.api.schemas import ImportBatch
from shopilot.db.connection import DuckDBConnection, connect
from shopilot.importing.models import RawTable
from shopilot.importing.roles import StagedTable
from shopilot.importing.store import (
    ensure_import_schema,
    load_batch,
    load_source_paths,
    save_batch,
)
from shopilot.main import create_app

TOKEN = "test-import-token"
HEADERS = {"X-Internal-Token": TOKEN}


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


async def _client(tmp_path: Path, workspace_id: str) -> httpx.AsyncClient:
    transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=tmp_path))
    setup_client = httpx.AsyncClient(transport=transport, base_url="http://test")
    initialized = await setup_client.put(f"/internal/v1/workspaces/{workspace_id}", headers=HEADERS)
    await setup_client.aclose()
    assert initialized.status_code == 204
    return httpx.AsyncClient(transport=transport, base_url="http://test")


async def _post_file(
    client: httpx.AsyncClient,
    workspace_id: str,
    name: str,
    content: bytes,
) -> httpx.Response:
    return await client.post(
        f"/internal/v1/workspaces/{workspace_id}/imports",
        headers=HEADERS,
        files={"files": (name, content, "text/csv")},
    )


@pytest.mark.anyio
async def test_import_upload_commit_poll_and_workspace_isolation(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    async with client:
        uploaded = await _post_file(
            client,
            workspace_id,
            "orders.csv",
            b"order_id,event_time,amount,channel\nA,2026-11-01,120000,Web\n",
        )
        assert uploaded.status_code == 202
        ImportBatch.model_validate(uploaded.json())
        assert uploaded.json()["status"] == "processing"
        batch_id = uploaded.json()["id"]
        polled = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        assert polled.status_code == 200
        body = polled.json()
        ImportBatch.model_validate(body)
        assert body["status"] == "completed"
        assert body["files"][0]["status"] == "accepted"
        assert body["report"]["tables"][0]["rowsAdded"] == 1
        assert body["report"]["tables"][0]["dateRange"] == {
            "start": "2026-11-01",
            "end": "2026-11-01",
        }
        database = tmp_path / "workspaces" / workspace_id / "warehouse.duckdb"
        connection = connect(database, read_only=True)
        try:
            catalog = connection.execute(
                "SELECT physical_name FROM meta.catalog_tables WHERE table_id = ?",
                [body["report"]["tables"][0]["tableId"]],
            ).fetchone()
            assert catalog is not None
            provenance = connection.execute(
                f'SELECT "_batch_id", "_source_file" FROM main."{catalog[0]}"'
            ).fetchone()
        finally:
            connection.close()
        assert provenance == (batch_id, "orders.csv")
        from shopilot.events.handlers import parse_import

        await parse_import(tmp_path, UUID(workspace_id), batch_id)
        connection = connect(database, read_only=True)
        try:
            row_count = connection.execute(f'SELECT count(*) FROM main."{catalog[0]}"').fetchone()
        finally:
            connection.close()
        assert row_count == (1,)

        second = await _post_file(
            client,
            workspace_id,
            "orders-update.csv",
            b"order_id,event_time,amount,channel\nA,2026-11-01,130000,Web\n",
        )
        assert second.status_code == 202
        second_poll = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{second.json()['id']}",
            headers=HEADERS,
        )
        second_body = second_poll.json()
        assert second_body["status"] == "completed"
        second_report = second_body["report"]["tables"][0]
        assert second_report["tableId"] == body["report"]["tables"][0]["tableId"]
        assert second_report["rowsOverwritten"] == 1
        connection = connect(database, read_only=True)
        try:
            value = connection.execute(
                f'SELECT amount FROM main."{catalog[0]}" WHERE order_id = ?', ["A"]
            ).fetchone()
        finally:
            connection.close()
        assert value == (130000,)

        foreign = await client.get(
            f"/internal/v1/workspaces/{uuid4()}/imports/{batch_id}", headers=HEADERS
        )
        assert foreign.status_code == 404


@pytest.mark.anyio
async def test_import_request_limits_and_internal_auth(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    async with client:
        no_files = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports", headers=HEADERS
        )
        assert no_files.status_code == 400
        assert no_files.json()["code"] == "NO_FILES"

        too_many = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports",
            headers=HEADERS,
            files=[("files", (f"{index}.csv", b"a,b\n1,2\n", "text/csv")) for index in range(11)],
        )
        assert too_many.status_code == 400
        assert too_many.json()["code"] == "TOO_MANY_FILES"

        unauthorized = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports",
            files={"files": ("orders.csv", b"a,b\n1,2\n", "text/csv")},
        )
        assert unauthorized.status_code == 401

        mixed = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports",
            headers=HEADERS,
            files=[
                ("files", ("bad.txt", b"not a supported format", "text/plain")),
                ("files", ("good.csv", b"order_id,amount\n1,2\n", "text/csv")),
            ],
        )
        assert mixed.status_code == 202
        mixed_body = mixed.json()
        mixed_poll = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{mixed_body['id']}",
            headers=HEADERS,
        )
        assert [item["status"] for item in mixed_poll.json()["files"]] == [
            "rejected",
            "accepted",
        ]

        all_rejected = await _post_file(client, workspace_id, "bad.txt", b"bad")
        assert all_rejected.status_code == 202
        all_rejected_poll = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{all_rejected.json()['id']}",
            headers=HEADERS,
        )
        assert all_rejected_poll.json()["status"] == "failed"
        assert all_rejected_poll.json()["files"][0]["status"] == "rejected"


@pytest.mark.anyio
async def test_workspace_row_limit_413_and_per_file_quota_continuation(
    tmp_path: Path,
) -> None:
    workspace_id = str(uuid4())
    database = tmp_path / "workspaces" / workspace_id / "warehouse.duckdb"
    database.parent.mkdir(parents=True)
    connection = connect(database)
    try:
        ensure_import_schema(connection)
        connection.execute(
            """
            INSERT INTO meta.catalog_tables
                (table_id, table_name, source_name, table_kind, physical_name, row_count,
                 columns_json, roles_json)
            VALUES ('seed', 'seed', 'seed', 'reference', 't_seed', 500000, '[]'::JSON, '{}'::JSON)
            """
        )
    finally:
        connection.close()

    client = await _client(tmp_path, workspace_id)
    async with client:
        rejected = await _post_file(client, workspace_id, "one.csv", b"id,value\n1,2\n")
        assert rejected.status_code == 413
        assert rejected.json()["code"] == "WORKSPACE_ROW_LIMIT"

    second_workspace = str(uuid4())
    client = await _client(tmp_path, second_workspace)
    database = tmp_path / "workspaces" / second_workspace / "warehouse.duckdb"
    connection = connect(database)
    try:
        ensure_import_schema(connection)
        connection.execute(
            """
            INSERT INTO meta.catalog_tables
                (table_id, table_name, source_name, table_kind, physical_name, row_count,
                 columns_json, roles_json)
            VALUES ('seed', 'seed', 'seed', 'reference', 't_seed', 499999, '[]'::JSON, '{}'::JSON)
            """
        )
    finally:
        connection.close()

    async with client:
        response = await client.post(
            f"/internal/v1/workspaces/{second_workspace}/imports",
            headers=HEADERS,
            files=[
                ("files", ("too-many.csv", b"id,value\n1,2\n3,4\n", "text/csv")),
                ("files", ("fits.csv", b"order_id,amount\n1,2\n", "text/csv")),
            ],
        )
        assert response.status_code == 202
        batch_id = response.json()["id"]
        polled = await client.get(
            f"/internal/v1/workspaces/{second_workspace}/imports/{batch_id}", headers=HEADERS
        )
        body = polled.json()
        assert body["status"] == "completed"
        assert [item["status"] for item in body["files"]] == ["rejected", "accepted"]
        assert "500.000" in body["files"][0]["error"]


@pytest.mark.anyio
async def test_confirmation_questions_and_invalid_state_errors(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    async with client:
        uploaded = await _post_file(
            client,
            workspace_id,
            "orders.csv",
            b"order_id,status\nA,On hold\n",
        )
        assert uploaded.status_code == 202
        batch_id = uploaded.json()["id"]
        pending = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        body = pending.json()
        assert body["status"] == "needs_confirmation"
        status_question = next(
            question for question in body["questions"] if question["type"] == "unknown_status"
        )
        staged = body["tables"][0]
        missing_answer = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}/confirm",
            headers=HEADERS,
            json={"tables": [], "answers": []},
        )
        assert missing_answer.status_code == 400
        assert missing_answer.json()["code"] == "MISSING_ANSWER"
        duplicate_roles = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}/confirm",
            headers=HEADERS,
            json={
                "tables": [
                    {
                        "stagedTableId": staged["stagedTableId"],
                        "columns": [
                            {"name": staged["columns"][0]["name"], "role": "record_id"},
                            {"name": staged["columns"][1]["name"], "role": "record_id"},
                        ],
                    }
                ],
                "answers": [{"questionId": status_question["id"], "option": "pending"}],
            },
        )
        assert duplicate_roles.status_code == 400
        assert duplicate_roles.json()["code"] == "DUPLICATE_ROLE"
        confirmation = {
            "tables": [
                {
                    "stagedTableId": staged["stagedTableId"],
                    "columns": [
                        {"name": column["name"], "role": column["detectedRole"]}
                        for column in staged["columns"]
                    ],
                }
            ],
            "answers": [{"questionId": status_question["id"], "option": "pending"}],
        }
        confirmed = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}/confirm",
            headers=HEADERS,
            json=confirmation,
        )
        assert confirmed.status_code == 202
        assert confirmed.json()["status"] == "committing"
        complete = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        assert complete.json()["status"] == "completed"

        repeated_file = await _post_file(
            client,
            workspace_id,
            "orders-again.csv",
            b"order_id,status\nA,On hold\n",
        )
        repeated_poll = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{repeated_file.json()['id']}",
            headers=HEADERS,
        )
        repeated_table = repeated_poll.json()["tables"][0]
        assert repeated_table["mappingReused"] is True
        assert repeated_table["appendToTableId"] == staged["stagedTableId"]

        repeated = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}/confirm",
            headers=HEADERS,
            json=confirmation,
        )
        assert repeated.status_code == 409
        assert repeated.json()["code"] == "INVALID_BATCH_STATUS"


@pytest.mark.anyio
async def test_confirmation_requires_every_pending_table(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    async with client:
        uploaded = await _post_file(client, workspace_id, "unknown.csv", b"foo,bar\nx,y\n")
        batch_id = uploaded.json()["id"]
        pending = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        body = pending.json()
        assert body["status"] == "needs_confirmation"
        assert any(table["requiresConfirmation"] for table in body["tables"])
        missing = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}/confirm",
            headers=HEADERS,
            json={"tables": [], "answers": []},
        )
        assert missing.status_code == 400
        assert missing.json()["code"] == "MISSING_CONFIRMATION"


@pytest.mark.anyio
async def test_commit_failure_rolls_back_all_table_writes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import shopilot.importing.commit as commit_module

    original_write = cast(
        Callable[
            [DuckDBConnection, ImportBatch, StagedTable, RawTable, dict[tuple[str, str], str]],
            dict[str, object],
        ],
        vars(commit_module)["_write_table"],
    )
    calls = 0

    def fail_second_table(
        connection: DuckDBConnection,
        batch: ImportBatch,
        staged: StagedTable,
        raw: RawTable,
        workspace_rules: dict[tuple[str, str], str],
    ) -> dict[str, object]:
        nonlocal calls
        calls += 1
        if calls == 2:
            raise RuntimeError("injected commit failure")
        return original_write(connection, batch, staged, raw, workspace_rules)

    monkeypatch.setattr(commit_module, "_write_table", fail_second_table)
    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    async with client:
        uploaded = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports",
            headers=HEADERS,
            files=[
                ("files", ("orders.csv", b"order_id,amount\n1,10\n", "text/csv")),
                ("files", ("catalog.csv", b"product,category\nx,y\n", "text/csv")),
            ],
        )
        batch_id = uploaded.json()["id"]
        polled = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        assert polled.json()["status"] == "failed"
        database = tmp_path / "workspaces" / workspace_id / "warehouse.duckdb"
        connection = connect(database, read_only=True)
        try:
            assert connection.execute("SELECT count(*) FROM meta.catalog_tables").fetchone() == (0,)
            names = connection.execute(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = 'main'"
            ).fetchall()
        finally:
            connection.close()
        assert not any(str(row[0]).startswith("t_") for row in names)


@pytest.mark.anyio
async def test_pending_confirmation_expires_and_removes_staging(tmp_path: Path) -> None:
    from shopilot.jobs.clean_staged import clean_staged_files

    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    async with client:
        uploaded = await _post_file(client, workspace_id, "unknown.csv", b"foo,bar\nx,y\n")
        batch_id = uploaded.json()["id"]
        database = tmp_path / "workspaces" / workspace_id / "warehouse.duckdb"
        connection = connect(database)
        try:
            batch = load_batch(connection, batch_id)
            assert batch is not None
            paths = load_source_paths(connection, batch_id)
            now = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh"))
            batch.created_at = now - timedelta(hours=25)
            save_batch(connection, batch, paths, reserved_rows=1)
        finally:
            connection.close()

        expired_count = await clean_staged_files(
            tmp_path, now=datetime.now(ZoneInfo("Asia/Ho_Chi_Minh"))
        )
        assert expired_count == 1
        expired = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        assert expired.json()["status"] == "failed"
        assert expired.json()["error"] == "Đã hết hạn xác nhận"
        assert not (tmp_path / "workspaces" / workspace_id / "staged" / batch_id).exists()


@pytest.mark.anyio
async def test_date_order_answer_is_applied_to_rows_and_report(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    async with client:
        uploaded = await _post_file(
            client,
            workspace_id,
            "dates.csv",
            b"order_id,event_time,amount\nA,01/02/2026,10\nB,03/04/2026,20\n",
        )
        batch_id = uploaded.json()["id"]
        pending = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        body = pending.json()
        date_question = next(
            question for question in body["questions"] if question["type"] == "date_order"
        )
        staged = body["tables"][0]
        confirmed = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}/confirm",
            headers=HEADERS,
            json={
                "tables": [
                    {
                        "stagedTableId": staged["stagedTableId"],
                        "columns": [
                            {"name": column["name"], "role": column["detectedRole"]}
                            for column in staged["columns"]
                        ],
                    }
                ],
                "answers": [{"questionId": date_question["id"], "option": "mdy"}],
            },
        )
        assert confirmed.status_code == 202
        finished = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        assert finished.json()["status"] == "completed"
        assert finished.json()["report"]["tables"][0]["dateRange"] == {
            "start": "2026-01-02",
            "end": "2026-03-04",
        }


@pytest.mark.anyio
async def test_duplicate_rows_keep_answer_is_applied_at_commit(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    async with client:
        uploaded = await _post_file(
            client,
            workspace_id,
            "products.csv",
            b"product,category\nTea,Drink\nTea,Drink\n",
        )
        batch_id = uploaded.json()["id"]
        pending = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        body = pending.json()
        question = next(item for item in body["questions"] if item["type"] == "duplicate_rows")
        staged = body["tables"][0]
        confirmed = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}/confirm",
            headers=HEADERS,
            json={
                "tables": [
                    {
                        "stagedTableId": staged["stagedTableId"],
                        "columns": [
                            {"name": column["name"], "role": column["detectedRole"]}
                            for column in staged["columns"]
                        ],
                    }
                ],
                "answers": [{"questionId": question["id"], "option": "keep"}],
            },
        )
        assert confirmed.status_code == 202
        finished = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        report = finished.json()["report"]["tables"][0]
        assert report["rowsAdded"] == 2
        assert report["rowsSkipped"] == 0
        database = tmp_path / "workspaces" / workspace_id / "warehouse.duckdb"
        connection = connect(database, read_only=True)
        try:
            physical = connection.execute(
                "SELECT physical_name FROM meta.catalog_tables WHERE table_id = ?",
                [report["tableId"]],
            ).fetchone()
            assert physical is not None
            rows = connection.execute(f'SELECT count(*) FROM main."{physical[0]}"').fetchone()
        finally:
            connection.close()
        assert rows == (2,)


@pytest.mark.parametrize(
    ("option", "expected_values", "expected_skipped"),
    [("blank", [(10,), (None,)], 0), ("drop_rows", [(10,)], 1)],
    ids=["4.1-unparsed-values-blank", "4.1-unparsed-values-drop-rows"],
)
@pytest.mark.anyio
async def test_unreadable_money_cells_are_asked_and_answer_applied_at_commit(
    tmp_path: Path, option: str, expected_values: list[tuple[int | None]], expected_skipped: int
) -> None:
    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    async with client:
        uploaded = await _post_file(
            client,
            workspace_id,
            "mixed.csv",
            b"order_id,amount\nA,10\nB,khong-ro\n",
        )
        batch_id = uploaded.json()["id"]
        pending = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        body = pending.json()
        assert body["status"] == "needs_confirmation"
        question = next(item for item in body["questions"] if item["type"] == "unparsed_values")
        assert question["column"] == "amount"
        assert question["affectedRows"] == 1
        assert [item["value"] for item in question["options"]] == ["blank", "drop_rows"]
        staged = body["tables"][0]
        confirmed = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}/confirm",
            headers=HEADERS,
            json={
                "tables": [
                    {
                        "stagedTableId": staged["stagedTableId"],
                        "columns": [
                            {"name": column["name"], "role": column["detectedRole"]}
                            for column in staged["columns"]
                        ],
                    }
                ],
                "answers": [{"questionId": question["id"], "option": option}],
            },
        )
        assert confirmed.status_code == 202
        finished = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        report = finished.json()["report"]["tables"][0]
        assert finished.json()["status"] == "completed"
        assert report["rowsSkipped"] == expected_skipped
        database = tmp_path / "workspaces" / workspace_id / "warehouse.duckdb"
        connection = connect(database, read_only=True)
        try:
            physical = connection.execute(
                "SELECT physical_name FROM meta.catalog_tables WHERE table_id = ?",
                [report["tableId"]],
            ).fetchone()
            assert physical is not None
            values = connection.execute(
                f'SELECT amount FROM main."{physical[0]}" ORDER BY order_id'
            ).fetchall()
            column_type = connection.execute(
                f'SELECT column_type FROM (DESCRIBE main."{physical[0]}") '
                "WHERE column_name = 'amount'"
            ).fetchone()
        finally:
            connection.close()
        # The column stays a money column: one unreadable cell no longer turns it into text.
        assert column_type == ("BIGINT",)
        assert values == expected_values


@pytest.mark.anyio
async def test_vietnamese_short_month_dates_import_without_questions(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    async with client:
        uploaded = await _post_file(
            client,
            workspace_id,
            "thang.csv",
            "Mã đơn,Ngày bán,Thành tiền\nA,1 thg 6 2025,120.000đ\nB,15 thg 6 2025,1tr2\n".encode(),
        )
        batch_id = uploaded.json()["id"]
        finished = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        body = finished.json()
        assert body["status"] == "completed", body["questions"]
        assert body["report"]["tables"][0]["dateRange"] == {
            "start": "2025-06-01",
            "end": "2025-06-15",
        }


@pytest.mark.anyio
async def test_unmatched_line_rows_are_kept_and_reported(tmp_path: Path) -> None:
    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    line_rows = [f"O1,Product {index}" for index in range(19)] + ["MISSING,Orphan"]
    async with client:
        uploaded = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports",
            headers=HEADERS,
            files=[
                (
                    "files",
                    ("orders.csv", b"order_id,event_time,amount\nO1,2026-11-01,100\n", "text/csv"),
                ),
                (
                    "files",
                    (
                        "lines.csv",
                        ("order_id,product\n" + "\n".join(line_rows) + "\n").encode(),
                        "text/csv",
                    ),
                ),
            ],
        )
        batch_id = uploaded.json()["id"]
        completed = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{batch_id}", headers=HEADERS
        )
        body = completed.json()
        assert body["status"] == "completed"
        line_report = next(
            table for table in body["report"]["tables"] if table["tableName"].startswith("lines")
        )
        assert line_report["rowsAdded"] == 20
        assert line_report["skipReasons"] == [
            {"reason": "Dòng không có đơn tương ứng.", "count": 1}
        ], body["tables"]


@pytest.mark.anyio
async def test_same_key_rows_of_one_batch_are_kept_and_a_later_batch_overwrites(
    tmp_path: Path,
) -> None:
    """§4: rows of a new batch overwrite earlier batches' rows with the same record_id + product;
    rows inside one batch never overwrite each other (two lines of the same item in one order)."""
    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    header = "order_id,event_time,product,quantity,amount\n"
    first = header + "A,2026-08-01,Trà sữa,1,40000\nA,2026-08-01,Trà sữa,2,80000\n"
    second = header + "A,2026-08-01,Trà sữa,3,120000\n"
    async with client:
        reports: list[dict[str, Any]] = []
        for content in (first, second):
            uploaded = await _post_file(client, workspace_id, "orders.csv", content.encode())
            body = (
                await client.get(
                    f"/internal/v1/workspaces/{workspace_id}/imports/{uploaded.json()['id']}",
                    headers=HEADERS,
                )
            ).json()
            assert body["status"] == "completed", body
            reports.append(body["report"]["tables"][0])
        overview = (
            await client.get(
                f"/internal/v1/workspaces/{workspace_id}/overview?period=all", headers=HEADERS
            )
        ).json()
    assert (reports[0]["rowsAdded"], reports[0]["rowsOverwritten"]) == (2, 0)
    assert (reports[1]["rowsAdded"], reports[1]["rowsOverwritten"]) == (0, 1)
    units = next(k for k in overview["kpis"] if k["metric"] == "units_sold")
    assert units["value"] == 3  # both lines of batch 1 replaced by the line of batch 2


@pytest.mark.anyio
async def test_single_sheet_excel_table_is_named_after_the_file_not_sheet1(
    tmp_path: Path,
) -> None:
    workspace_id = str(uuid4())
    client = await _client(tmp_path, workspace_id)
    fixture = Path(__file__).parent.parent / "fixtures" / "files" / "shopee-don-hang.xlsx"
    async with client:
        uploaded = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/imports",
            headers=HEADERS,
            files={"files": (fixture.name, fixture.read_bytes(), "application/octet-stream")},
            data={"sourceNames": "Shopee"},
        )
        assert uploaded.status_code == 202
        polled = await client.get(
            f"/internal/v1/workspaces/{workspace_id}/imports/{uploaded.json()['id']}",
            headers=HEADERS,
        )
    body = polled.json()
    assert [table["name"] for table in body["tables"]] == ["Shopee - shopee-don-hang"]
