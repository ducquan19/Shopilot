from __future__ import annotations

import io
import logging
import sys
from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from shopilot.main import create_app
from shopilot.observability.logs import (
    configure_logging,
    log_event,
    request_id_var,
    workspace_id_var,
)
from tests.conftest import LogLines
from tests.qa.fake_llm import FakeLLM, plan, time
from tests.qa.test_service import SALES, SALES_MODEL, build_warehouse

LOGGER = logging.getLogger("shopilot.test")
TOKEN = "test-internal-token"


def test_json_formatter_one_line_unicode(raw_log: io.StringIO, log_lines: LogLines) -> None:
    try:
        raise ValueError("dòng 1\ndòng 2")
    except ValueError:
        log_event(LOGGER, "error", level=logging.ERROR, message="Lỗi đọc file", exc_info=True)

    assert len(raw_log.getvalue().splitlines()) == 1
    assert "Lỗi đọc file" in raw_log.getvalue()  # not \u-escaped
    [line] = log_lines()
    assert line["event"] == "error"
    assert line["message"] == "Lỗi đọc file"
    assert line["level"] == "error"
    assert line["service"] == "ai-services"
    assert line["error_type"] == "ValueError"
    assert "dòng 2" in line["stack"]
    assert line["ts"].endswith("+07:00")


def test_log_event_drops_unknown_fields(log_lines: LogLines) -> None:
    log_event(LOGGER, "qa.answered", outcome="answer", cell_value="Trà sữa")

    [line] = log_lines()
    assert line["outcome"] == "answer"
    assert "cell_value" not in line


def test_plain_message_becomes_the_event(log_lines: LogLines) -> None:
    LOGGER.info("ImportFailed", extra={"batch_id": "b1", "rows": [["Trà sữa"]]})

    [line] = log_lines()
    assert line["event"] == "ImportFailed"
    assert line["batch_id"] == "b1"
    assert "rows" not in line


def test_context_ids_in_records(log_lines: LogLines) -> None:
    request_token = request_id_var.set("11111111-1111-4111-8111-111111111111")
    workspace_token = workspace_id_var.set("22222222-2222-4222-8222-222222222222")
    try:
        log_event(LOGGER, "qa.answered", outcome="answer")
    finally:
        request_id_var.reset(request_token)
        workspace_id_var.reset(workspace_token)

    [line] = log_lines()
    assert line["request_id"] == "11111111-1111-4111-8111-111111111111"
    assert line["workspace_id"] == "22222222-2222-4222-8222-222222222222"


@pytest.mark.anyio
async def test_no_cell_values_in_logs(tmp_path: Path, raw_log: io.StringIO) -> None:
    """Q&A and import runs log ids, counts and timings, never values from the data."""
    workspace_id = str(uuid4())
    build_warehouse(tmp_path / "workspaces" / workspace_id / "warehouse.duckdb", SALES, SALES_MODEL)
    llm = FakeLLM(
        [plan(time=time("last_month", "tháng vừa rồi"), group_by=["product"])],
        [{"text": "Trà sữa dẫn đầu với 510.000đ.", "followups": ["Cà phê thì sao?"]}],
    )
    transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=tmp_path, llm=llm))
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            f"/internal/v1/workspaces/{workspace_id}/answers",
            headers={"X-Internal-Token": TOKEN},
            json={"question": "Món nào doanh thu cao nhất tháng vừa rồi?", "history": []},
        )
    assert response.status_code == 200

    from tests.api.test_import_to_overview import (
        test_imported_orders_and_lines_feed_the_overview as run_import,
    )

    await run_import(tmp_path / "import")

    logged = raw_log.getvalue()
    assert "qa.answered" in logged
    assert "ImportCompleted" in logged
    for value in ("Trà sữa", "Cà phê", "Bánh", "GrabFood", "510.000", "65000", "O1,"):
        assert value not in logged, value


def test_configure_logging_writes_utf8_on_a_non_utf8_stdout(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Windows redirects stdout as cp1252; Vietnamese log lines must still be written."""
    raw = io.BytesIO()
    monkeypatch.setattr(sys, "stdout", io.TextIOWrapper(raw, encoding="cp1252"))
    root = logging.getLogger()
    before = list(root.handlers)
    previous_level = root.level
    try:
        configure_logging("INFO")
        log_event(LOGGER, "qa.answered", question="Doanh thu tháng 3 là bao nhiêu?")
        sys.stdout.flush()
    finally:
        for handler in list(root.handlers):
            if handler not in before:
                root.removeHandler(handler)
        root.setLevel(previous_level)

    assert "Doanh thu tháng 3 là bao nhiêu?" in raw.getvalue().decode("utf-8")
