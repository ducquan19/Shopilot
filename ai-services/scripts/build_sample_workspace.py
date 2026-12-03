"""Build the pre-built sample workspace cloned by "Dùng thử ngay" (F02, SHP-011).

Imports `data/sample` through the real import pipeline (internal API, in process), confirming
columns and answering the data questions the way the sample's owner would (`manifest.json`:
`roles`, `notSales`, `rules`), then writes `{data_root}/sample/warehouse.duckdb`.

It then asks the sample conversations (`manifest.json` → `sampleConversations`) through the real
Q&A pipeline, so every number comes from a query, and writes `{data_root}/sample/answers/` and
`{data_root}/sample/conversations.json` (contract `SampleConversation`). This calls OpenAI.

Usage: cd ai-services && uv run python scripts/build_sample_workspace.py [sample_dir] [data_root]
(defaults: ../data/sample and DATA_ROOT from the settings).
"""

from __future__ import annotations

import asyncio
import json
import shutil
import sys
import tempfile
import time
from pathlib import Path
from typing import Any
from uuid import uuid4

import httpx

from shopilot.main import create_app
from shopilot.workspace.sample import (
    sample_answers_path,
    sample_conversations_path,
    sample_workspace_path,
)

TOKEN = "build-sample-workspace"
HEADERS = {"X-Internal-Token": TOKEN}
MAX_FILES = 10
POLL_SECONDS = 1.0
HISTORY_TURNS = 5  # contract `AnswerRequest.history`


def _role(manifest: dict[str, Any], file_name: str, column: dict[str, Any]) -> str | None:
    """The role the owner confirms in "2. Xác nhận cột"."""
    if file_name in manifest.get("notSales", []):
        return None
    confirmed: dict[str, str] | None = manifest.get("roles", {}).get(file_name)
    if confirmed is not None:
        return confirmed.get(column["name"])
    return column["detectedRole"]


def _answer(manifest: dict[str, Any], question: dict[str, Any], files: list[str]) -> str:
    for rule in manifest["rules"]:
        if rule["type"] != question["type"] or rule["file"] not in files:
            continue
        if question["type"] == "order_amount_gap" and rule.get("value") != question.get("value"):
            continue
        return str(rule["option"])
    if question["type"] == "table_purpose":
        return "sales" if not set(files) & set(manifest.get("notSales", [])) else "not_sales"
    if question["type"] == "unknown_status" and set(files) <= set(manifest.get("notSales", [])):
        return "pending"  # status words of non-sales tables (customers, purchases) are unused
    raise SystemExit(f"No answer in manifest.json for {question['type']} on {files}")


async def _wait(client: httpx.AsyncClient, url: str) -> dict[str, Any]:
    while True:
        batch: dict[str, Any] = (await client.get(url, headers=HEADERS)).json()
        if batch["status"] not in ("processing", "committing"):
            return batch
        await asyncio.sleep(POLL_SECONDS)


async def _import(
    client: httpx.AsyncClient,
    base: str,
    sample_dir: Path,
    manifest: dict[str, Any],
    sources: list[dict[str, str]],
) -> None:
    files = [
        ("files", (source["file"], (sample_dir / source["file"]).read_bytes()))
        for source in sources
    ]
    names = [("sourceNames", (None, source["sourceName"])) for source in sources]
    started = time.perf_counter()
    uploaded = await client.post(f"{base}/imports", headers=HEADERS, files=[*files, *names])
    if uploaded.status_code != 202:
        raise SystemExit(f"Upload failed: {uploaded.status_code} {uploaded.text}")
    url = f"{base}/imports/{uploaded.json()['id']}"
    batch = await _wait(client, url)
    while batch["status"] == "needs_confirmation":
        by_id = {table["stagedTableId"]: table for table in batch["tables"]}
        answers = [
            {
                "questionId": question["id"],
                "option": _answer(
                    manifest,
                    question,
                    [by_id[table_id]["fileName"] for table_id in question["stagedTableIds"]],
                ),
            }
            for question in batch["questions"]
        ]
        body = {
            "tables": [
                {
                    "stagedTableId": table["stagedTableId"],
                    "columns": [
                        {"name": column["name"], "role": _role(manifest, table["fileName"], column)}
                        for column in table["columns"]
                    ],
                }
                for table in batch["tables"]
            ],
            "answers": answers,
        }
        confirmed = await client.post(f"{url}/confirm", headers=HEADERS, json=body)
        if confirmed.status_code != 202:
            raise SystemExit(f"Confirm failed: {confirmed.status_code} {confirmed.text}")
        batch = await _wait(client, url)
    if batch["status"] != "completed":
        raise SystemExit(f"Import failed: {batch['status']} {batch.get('error')}")
    added = sum(table["rowsAdded"] for table in batch["report"]["tables"])
    print(f"Imported {len(sources)} files, {added} rows in {time.perf_counter() - started:.0f} s")


async def _confirm_groups(client: httpx.AsyncClient, base: str, manifest: dict[str, Any]) -> None:
    """Accept the product groups the owner confirmed (`productGroups`), reject the others (F05)."""
    confirmed = {
        frozenset(group["names"]): group["name"] for group in manifest.get("productGroups", [])
    }
    response = await client.get(f"{base}/product-groups?status=suggested", headers=HEADERS)
    accepted = 0
    for group in response.json():
        names = frozenset(member["name"] for member in group["members"])
        action = "accept" if names in confirmed else "reject"
        result = await client.post(f"{base}/product-groups/{group['id']}/{action}", headers=HEADERS)
        if result.status_code != 200:
            raise SystemExit(f"Product group {action} failed: {result.status_code} {result.text}")
        accepted += action == "accept"
    print(f"Confirmed {accepted} product groups of {len(confirmed)} in manifest.json")


async def _ask_conversations(
    client: httpx.AsyncClient, base: str, manifest: dict[str, Any]
) -> list[dict[str, Any]]:
    """Ask each sample conversation turn by turn, with history, like the chat page does (F07)."""
    sample: dict[str, Any] = manifest.get("sampleConversations", {})
    conversations: list[dict[str, Any]] = []
    for questions in sample.get("conversations", []):
        turns: list[dict[str, Any]] = []
        for question in questions:
            history = [
                {"question": turn["question"], "answerId": turn["answer"]["answerId"]}
                for turn in turns[-HISTORY_TURNS:]
            ]
            response = await client.post(
                f"{base}/answers",
                headers=HEADERS,
                json={"question": question, "history": history, "now": sample["now"]},
            )
            answer: dict[str, Any] = response.json()
            if response.status_code != 200 or answer.get("kind") == "error":
                raise SystemExit(f"Sample question failed: {question!r} -> {response.text}")
            print(f"  [{answer['kind']}] {question} -> {answer['text']}")
            turns.append({"question": question, "answer": answer})
        conversations.append({"title": questions[0], "messages": turns})
    print(f"Answered {len(conversations)} sample conversations")
    return conversations


async def build(sample_dir: Path, data_root: Path) -> Path:
    manifest: dict[str, Any] = json.loads((sample_dir / "manifest.json").read_text("utf-8"))
    sources: list[dict[str, str]] = manifest["sources"]
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        workspace_id = str(uuid4())
        transport = httpx.ASGITransport(app=create_app(TOKEN, data_root=root))
        async with httpx.AsyncClient(
            transport=transport, base_url="http://build", timeout=None
        ) as client:
            base = f"/internal/v1/workspaces/{workspace_id}"
            await client.put(base, headers=HEADERS)
            for start in range(0, len(sources), MAX_FILES):
                await _import(
                    client, base, sample_dir, manifest, sources[start : start + MAX_FILES]
                )
            await _confirm_groups(client, base, manifest)
            conversations = await _ask_conversations(client, base, manifest)
        workspace = root / "workspaces" / workspace_id
        target = sample_workspace_path(data_root)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(workspace / "warehouse.duckdb", target)
        answers = sample_answers_path(data_root)
        shutil.rmtree(answers, ignore_errors=True)
        if (workspace / "answers").is_dir():
            shutil.copytree(workspace / "answers", answers)
        sample_conversations_path(data_root).write_text(
            json.dumps(conversations, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    return target


def main() -> None:
    sample_dir = (
        Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parents[2] / "data" / "sample"
    )
    if len(sys.argv) > 2:
        data_root = Path(sys.argv[2])
    else:
        from shopilot.config import get_settings

        data_root = Path(get_settings().data_root)
    print(f"Sample workspace written to {asyncio.run(build(sample_dir, data_root))}")


if __name__ == "__main__":
    main()
