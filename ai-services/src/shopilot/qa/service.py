"""One question → one `Answer` (contracts/openapi.yaml), following ADR-0005 end to end.

plan (LLM, strong) → validate → anchor + periods (code) → SQL over the views (code) → sandbox →
wording (LLM, fast) + number check → visual + trace. Never raises for model or SQL failures:
those become `kind = error`.
"""

from __future__ import annotations

import json
import logging
import time
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from typing import Any, cast
from zoneinfo import ZoneInfo

from pydantic import ValidationError

from shopilot.api.schemas import AnswerModel, AnswerRequest
from shopilot.db.sandbox import SandboxError, open_sandbox
from shopilot.llm.client import LLMBudgetExceeded, LLMError, StructuredLLM
from shopilot.llm.prompts import load_prompt
from shopilot.observability.logs import log_event
from shopilot.qa.answer_text import write_answer
from shopilot.qa.execute import Executor, PlanResult
from shopilot.qa.guards import looks_like_injection, sanitize_question
from shopilot.qa.plan import InvalidPlanError, QueryPlan, validate_plan
from shopilot.qa.profile import WorkspaceProfile, cached_profile
from shopilot.qa.sql_guard import UnsafeSqlError
from shopilot.qa.time import Anchor, TimeExprError, choose_anchor
from shopilot.qa.trace import build_trace, source_rows

LOGGER = logging.getLogger("shopilot.qa")
TIMEZONE = ZoneInfo("Asia/Ho_Chi_Minh")
PLAN_PROMPT = "qa_plan.v2"
MAX_BAR_GROUPS = 12

ERROR_TEXT = "Có lỗi, vui lòng thử lại"
BUDGET_TEXT = "Shopilot đang tạm hết lượt trả lời hôm nay. Vui lòng thử lại sau."
NOT_FOUND_TEXT = "Không tìm thấy thông tin này trong dữ liệu"
OUT_OF_SCOPE_TEXT = "Shopilot chỉ trả lời câu hỏi về dữ liệu bán hàng của cửa hàng bạn."
# Empty chat (F02, F07, DESIGN.md → Screens 3): 4 questions the sample data can answer.
STARTER_QUESTIONS = (
    "Tổng doanh thu tháng vừa rồi là bao nhiêu?",
    "Doanh thu tháng 2 là bao nhiêu?",
    "Top 5 sản phẩm bán chạy quý này?",
    "Ngày nào trong tuần bán được nhiều nhất?",
)
SUGGESTIONS = (
    "Tổng doanh thu tháng vừa rồi là bao nhiêu?",
    "Top 5 sản phẩm bán chạy quý này?",
    "Ngày nào trong tuần bán được nhiều nhất?",
)


def _as_dict(value: object) -> dict[str, Any] | None:
    return cast(dict[str, Any], value) if isinstance(value, dict) else None


@dataclass(frozen=True)
class AnswerStore:
    """Resolved plans per answer, for follow-up questions and source rows (F08)."""

    directory: Path

    def save(self, answer_id: str, record: dict[str, Any]) -> None:
        self.directory.mkdir(parents=True, exist_ok=True)
        (self.directory / f"{answer_id}.json").write_text(
            json.dumps(record, ensure_ascii=False, default=str), encoding="utf-8"
        )

    def load(self, answer_id: str) -> dict[str, Any] | None:
        if not answer_id or "/" in answer_id or "\\" in answer_id or ".." in answer_id:
            return None
        path = self.directory / f"{answer_id}.json"
        if not path.exists():
            return None
        loaded: object = json.loads(path.read_text(encoding="utf-8"))
        return _as_dict(loaded)


def _today(request: AnswerRequest) -> date:
    if request.now is not None:
        return request.now.astimezone(TIMEZONE).date()
    return datetime.now(TIMEZONE).date()


def _previous_plan(request: AnswerRequest, store: AnswerStore) -> dict[str, Any] | None:
    for turn in reversed(request.history):
        record = store.load(turn.answer_id)
        plan = _as_dict(record.get("plan")) if record else None
        if plan is not None:
            return plan
    return None


def _anchor_json(anchor: Anchor) -> dict[str, Any]:
    return {
        "date": anchor.date.isoformat(),
        "rule": anchor.rule,
        "dataEndsAt": anchor.data_ends_at.isoformat() if anchor.data_ends_at else None,
    }


def _visual(result: PlanResult) -> dict[str, Any] | None:
    if len(result.rows) < 2:
        return None
    columns = [{"key": c.key, "label": c.label, "format": c.format} for c in result.columns]
    data = {"columns": columns, "rows": result.rows}
    metric_keys = [c.key for c in result.columns if c.key not in (*result.dimensions, "period")]
    if result.time_series and len(result.periods) == 1:
        kind, x_key, y_keys = "line", result.dimensions[0], metric_keys[:1]
    elif not result.dimensions and result.comparisons:
        kind, x_key, y_keys = "bar", "period", metric_keys[:1]
    elif len(result.dimensions) == 1 and len(result.rows) <= MAX_BAR_GROUPS:
        kind, x_key, y_keys = "bar", result.dimensions[0], metric_keys[:1]
    else:
        kind, x_key, y_keys = "table", None, []
    return {
        "type": kind,
        "xKey": x_key,
        "yKeys": y_keys,
        "data": data,
        "truncated": result.truncated,
    }


def _trace(result: PlanResult, connection: Any) -> dict[str, Any]:
    return build_trace(
        connection,
        periods=[
            {
                "label": p.label,
                "start": p.start.isoformat(),
                "end": p.end.isoformat(),
                "partial": p.partial,
            }
            for p in result.periods
        ],
        metrics=result.metrics,
        sources=result.sources,
        used=result.used,
        sql=result.sql,
    )


def _plan_from_llm(
    llm: StructuredLLM, question: str, profile: WorkspaceProfile, previous: dict[str, Any] | None
) -> QueryPlan:
    payload = json.dumps(
        {"question": question, "catalog": profile.for_llm(), "previous_plan": previous},
        ensure_ascii=False,
    )
    last_error: Exception | None = None
    for _attempt in range(2):
        try:
            plan = llm.structured(
                tier="strong",
                schema=QueryPlan,
                instructions=load_prompt(PLAN_PROMPT),
                input=payload,
                purpose="qa_plan",
            )
            return validate_plan(plan)
        except InvalidPlanError as error:
            last_error = error
    raise InvalidPlanError(str(last_error))


def _guard(fired: list[str], guard: str, action: str) -> None:
    fired.append(guard)
    log_event(LOGGER, "qa.guard", guard=guard, action=action)


def _finish(answer: dict[str, Any]) -> dict[str, Any]:
    """Validate against the contract and return the JSON body."""
    return AnswerModel.model_validate(answer).model_dump(by_alias=True, mode="json")


def _simple(
    answer_id: str,
    kind: str,
    text: str,
    *,
    anchor: Anchor | None = None,
    available: Sequence[str] = (),
    followups: Sequence[str] = SUGGESTIONS,
) -> dict[str, Any]:
    return _finish(
        {
            "answerId": answer_id,
            "kind": kind,
            "text": text,
            "visual": None,
            "anchor": _anchor_json(anchor) if anchor else None,
            "trace": None,
            "availableData": list(available),
            "followups": list(followups)[:3],
        }
    )


def answer_question(
    *,
    warehouse: Path,
    store: AnswerStore,
    request: AnswerRequest,
    llm: StructuredLLM | None,
) -> dict[str, Any]:
    answer_id = str(uuid.uuid4())
    started = time.perf_counter()
    question = sanitize_question(request.question)
    outcome = "error"
    fired: list[str] = []
    try:
        if looks_like_injection(question):
            outcome = "out_of_scope"
            _guard(fired, "injection_pattern", "refused")
            return _simple(answer_id, "out_of_scope", OUT_OF_SCOPE_TEXT)
        if not warehouse.exists():
            outcome = "no_data"
            return _simple(
                answer_id,
                "no_data",
                "Chưa có dữ liệu bán hàng.",
                available=["Chưa có dữ liệu bán hàng. Hãy tải file đơn hàng lên ở mục Dữ liệu."],
            )
        if llm is None:
            raise LLMError("no model configured")
        connection = open_sandbox(warehouse)
        try:
            profile = cached_profile(connection, warehouse)
            plan = _plan_from_llm(llm, question, profile, _previous_plan(request, store))
            if plan.intent == "out_of_scope":
                outcome = "out_of_scope"
                _guard(fired, "scope_prompt", "refused")
                return _simple(answer_id, "out_of_scope", OUT_OF_SCOPE_TEXT)
            if plan.intent == "not_found" or profile.is_empty:
                outcome = "not_found"
                return _simple(
                    answer_id, "not_found", NOT_FOUND_TEXT, available=profile.available_data()
                )
            assert profile.data_end is not None
            explicit = plan.time.day if plan.time and plan.time.kind == "date" else None
            anchor = choose_anchor(
                question, today=_today(request), data_end=profile.data_end, explicit_date=explicit
            )
            executor = Executor(connection, profile, anchor.date)
            result = (
                executor.custom(plan.custom_sql or "")
                if plan.intent == "custom_sql"
                else executor.execute(plan)
            )
            if result.kind != "answer":
                outcome = result.kind
                message = result.message or NOT_FOUND_TEXT
                text = message[0].upper() + message[1:]
                if not text.endswith("."):
                    text += "."
                return _simple(
                    answer_id, result.kind, text, anchor=anchor, available=profile.available_data()
                )
            before = len(fired)
            text, followups, verified = write_answer(llm, question, result, anchor, fired=fired)
            for guard in fired[before:]:
                action = "retried" if verified else "template"
                log_event(
                    LOGGER,
                    "qa.guard",
                    guard=guard,
                    action="dropped_followups" if guard == "followup_check" else action,
                )
            trace = _trace(result, connection) if result.metrics or result.sql else None
        finally:
            connection.close()
        store.save(
            answer_id,
            {
                "question": question,
                "plan": plan.model_dump(mode="json"),
                "sources": result.sources,
                "createdAt": datetime.now(TIMEZONE).isoformat(),
            },
        )
        outcome = "answer"
        return _finish(
            {
                "answerId": answer_id,
                "kind": "answer",
                "text": text,
                "isEstimate": result.is_estimate,
                "visual": _visual(result),
                "anchor": _anchor_json(anchor),
                "trace": trace,
                "availableData": [],
                "followups": followups or list(SUGGESTIONS),
            }
        )
    except LLMBudgetExceeded:
        outcome = "budget_exhausted"
        return _simple(answer_id, "error", BUDGET_TEXT, followups=())
    except (
        LLMError,
        InvalidPlanError,
        UnsafeSqlError,
        SandboxError,
        TimeExprError,
        ValidationError,
        OSError,
        ValueError,
    ) as error:
        log_event(LOGGER, "error", level=logging.WARNING, error_type=type(error).__name__)
        return _simple(answer_id, "error", ERROR_TEXT, followups=())
    finally:
        log_event(
            LOGGER,
            "qa.answered",
            question=question,
            outcome=outcome,
            ms=round((time.perf_counter() - started) * 1000),
            guards=fired,
        )


def answer_source_rows(
    *, warehouse: Path, store: AnswerStore, answer_id: str
) -> dict[str, Any] | None:
    """Up to 50 source rows of a stored answer (F08), or None when the answer is unknown."""
    record = store.load(answer_id)
    if record is None or not warehouse.exists():
        return None
    sources: list[tuple[str, str]] = []
    raw: object = record.get("sources")
    for item in cast(list[object], raw) if isinstance(raw, list) else []:
        pair = cast(list[object], item) if isinstance(item, (list, tuple)) else []
        if len(pair) == 2:
            sources.append((str(pair[0]), str(pair[1])))
    connection = open_sandbox(warehouse)
    try:
        return source_rows(connection, sources)
    finally:
        connection.close()
