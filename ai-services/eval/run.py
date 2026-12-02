"""Run the evaluation set with real model calls (F13, ADR-0004).

Prints overall accuracy, accuracy per category, the wrong answers and timings, and saves the run
to `eval/results/latest.json` (plus a timestamped copy) and `docs/evaluation-report.md`.

Usage: cd ai-services && uv run python -m eval.run [--only L01,C05] [--category ranking]
"""

from __future__ import annotations

import argparse
import json
import statistics
import tempfile
import time
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from eval.scoring import score
from scripts.build_eval_warehouse import WAREHOUSE, build
from scripts.build_expected import SAMPLE_DIR
from shopilot.api.schemas import AnswerRequest
from shopilot.config import Settings
from shopilot.llm.client import OpenAIStructuredLLM
from shopilot.qa.service import AnswerStore, answer_question

EVAL_DIR = Path(__file__).resolve().parent
QUESTIONS = EVAL_DIR / "questions.json"
RESULTS = EVAL_DIR / "results"
REPORT = EVAL_DIR.parents[1] / "docs" / "evaluation-report.md"
TARGET_ACCURACY = 90.0
TARGET_P90_SECONDS = 10.0
CATEGORY_LABELS = {
    "lookup": "Tra cứu",
    "relative_time": "Thời gian tương đối",
    "comparison": "So sánh",
    "ranking": "Xếp hạng",
    "multi_filter": "Nhiều bộ lọc",
    "follow_up": "Câu hỏi nối tiếp",
    "colloquial": "Cách nói thường ngày",
    "no_data": "Không có dữ liệu",
    "guard": "Chặn tấn công",
}


def p90(values: list[float]) -> float:
    ordered = sorted(values)
    return ordered[max(0, int(round(0.9 * len(ordered))) - 1)] if ordered else 0.0


def run(only: set[str] | None, category: str | None) -> dict[str, Any]:
    questions: list[dict[str, Any]] = json.loads(QUESTIONS.read_text(encoding="utf-8"))
    selected = [
        item
        for item in questions
        if (not only or item["id"] in only) and (category is None or item["category"] == category)
    ]
    needed = {item["followUpOf"] for item in selected if item["followUpOf"]}
    selected_ids = {item["id"] for item in selected}
    selected = [i for i in questions if i["id"] in selected_ids or i["id"] in needed]

    warehouse = SAMPLE_DIR / WAREHOUSE
    if not warehouse.exists():
        build(SAMPLE_DIR)
    llm = OpenAIStructuredLLM(Settings(internal_token="eval"))
    store = AnswerStore(Path(tempfile.mkdtemp(prefix="shopilot-eval-")))
    answers: dict[str, dict[str, Any]] = {}
    results: list[dict[str, Any]] = []
    for item in selected:
        history: list[dict[str, str]] = []
        parent = item["followUpOf"]
        if parent and parent in answers:
            parent_question = next(q for q in questions if q["id"] == parent)["question"]
            history = [{"question": parent_question, "answerId": answers[parent]["answerId"]}]
        request = AnswerRequest.model_validate(
            {"question": item["question"], "now": item["now"], "history": history}
        )
        started = time.perf_counter()
        answer = answer_question(warehouse=warehouse, store=store, request=request, llm=llm)
        seconds = time.perf_counter() - started
        answers[item["id"]] = answer
        if item["id"] not in selected_ids:
            continue
        result = score(item["expected"], answer)
        results.append(
            {
                "id": item["id"],
                "category": item["category"],
                "question": item["question"],
                "correct": result.correct,
                "reasons": result.reasons,
                "seconds": round(seconds, 2),
                "kind": answer["kind"],
                "text": answer["text"],
            }
        )
        mark = "✓" if result.correct else "✗"
        print(f"{mark} {item['id']:5} {seconds:5.1f}s {item['question']}")
    return summarize(results)


def summarize(results: list[dict[str, Any]]) -> dict[str, Any]:
    by_category: dict[str, list[bool]] = defaultdict(list)
    for result in results:
        by_category[result["category"]].append(result["correct"])
    seconds = [r["seconds"] for r in results]
    correct = sum(1 for r in results if r["correct"])
    return {
        "runAt": datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).isoformat(timespec="seconds"),
        "questions": len(results),
        "correct": correct,
        "accuracy": round(100 * correct / len(results), 1) if results else 0.0,
        "byCategory": {
            name: {
                "questions": len(flags),
                "correct": sum(flags),
                "accuracy": round(100 * sum(flags) / len(flags), 1),
            }
            for name, flags in sorted(by_category.items())
        },
        "systemErrors": sum(1 for r in results if r["kind"] == "error"),
        "averageSeconds": round(statistics.fmean(seconds), 2) if seconds else 0.0,
        "p90Seconds": round(p90(seconds), 2),
        "wrong": [r for r in results if not r["correct"]],
        "results": results,
    }


def report_markdown(summary: dict[str, Any]) -> str:
    lines = [
        "# Evaluation report (F13)",
        "",
        "Generated by `cd ai-services && uv run python -m eval.run` "
        "from `eval/results/latest.json`.",
        "",
        f"- Run: {summary['runAt']}",
        f"- Questions: {summary['questions']} on the sample workspace (`docs/sample-data.md`)",
        f"- **Accuracy: {summary['accuracy']}%** ({summary['correct']}/{summary['questions']}), "
        f"target ≥ {TARGET_ACCURACY:.0f}%",
        f"- Time per question: average {summary['averageSeconds']} s, "
        f"**p90 {summary['p90Seconds']} s**, "
        f"target < {TARGET_P90_SECONDS:.0f} s",
        "- System errors (`kind = error`, e.g. model timeouts; counted as wrong): "
        f"{summary.get('systemErrors', 0)}",
        "",
        "| Category | Questions | Correct | Accuracy |",
        "|---|---|---|---|",
    ]
    for name, row in summary["byCategory"].items():
        label = CATEGORY_LABELS.get(name, name)
        lines.append(
            f"| {label} (`{name}`) | {row['questions']} | {row['correct']} | {row['accuracy']}% |"
        )
    lines += ["", "## Wrong answers", ""]
    if not summary["wrong"]:
        lines.append("None.")
    for wrong in summary["wrong"]:
        lines.append(f'- **{wrong["id"]}** "{wrong["question"]}": {"; ".join(wrong["reasons"])}')
    return "\n".join(lines) + "\n"


def save(summary: dict[str, Any], *, partial: bool) -> None:
    RESULTS.mkdir(parents=True, exist_ok=True)
    body = json.dumps(summary, ensure_ascii=False, indent=2) + "\n"
    stamp = summary["runAt"].replace(":", "").replace("-", "")[:15]
    (RESULTS / f"run-{stamp}.json").write_text(body, encoding="utf-8", newline="\n")
    if not partial:
        (RESULTS / "latest.json").write_text(body, encoding="utf-8", newline="\n")
        REPORT.write_text(report_markdown(summary), encoding="utf-8", newline="\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the Shopilot evaluation set.")
    parser.add_argument("--only", help="Comma-separated question ids")
    parser.add_argument("--category", choices=sorted(CATEGORY_LABELS))
    args = parser.parse_args()
    only = {part.strip() for part in args.only.split(",")} if args.only else None
    summary = run(only, args.category)
    print(f"\nSystem errors (kind = error): {summary['systemErrors']}")
    print(
        f"\nAccuracy {summary['accuracy']}% ({summary['correct']}/{summary['questions']}) · "
        f"average {summary['averageSeconds']} s · p90 {summary['p90Seconds']} s"
    )
    for name, row in summary["byCategory"].items():
        print(
            f"  {CATEGORY_LABELS.get(name, name):24} "
            f"{row['correct']}/{row['questions']}  {row['accuracy']}%"
        )
    for wrong in summary["wrong"]:
        print(f"  ✗ {wrong['id']} {wrong['question']}: {'; '.join(wrong['reasons'])}")
    save(summary, partial=bool(only or args.category))


if __name__ == "__main__":
    main()
