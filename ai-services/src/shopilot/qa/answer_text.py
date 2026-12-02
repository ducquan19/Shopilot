"""Answer wording (LLM, fast tier) and the number check (specs/domains.md §8, ADR-0005 decision 5).

Code formats every number first; the model only arranges the given facts into a short Vietnamese
paragraph. A checker verifies that every number in the text appears in the facts. On failure the
model gets one retry; after that the answer uses a fixed template.
"""

from __future__ import annotations

import json
import re
from decimal import Decimal, InvalidOperation
from typing import Any

from pydantic import BaseModel, ConfigDict

from shopilot.formatting import (
    format_date,
    format_decimal,
    format_int,
    format_millions,
    format_money,
    format_percent,
)
from shopilot.llm.client import LLMError, StructuredLLM
from shopilot.llm.prompts import load_prompt
from shopilot.qa.execute import Column, PlanResult, period_text
from shopilot.qa.guards import (
    ANSWER_MAX_CHARS,
    FOLLOWUP_MAX_CHARS,
    output_problems,
    untrusted,
)
from shopilot.qa.time import Anchor
from shopilot.semantic.metrics import METRICS

PROMPT = "qa_answer.v2"
MAX_RESULT_ROWS_TO_LLM = 200
MAX_FOLLOWUPS = 3
_NUMBER = re.compile(r"\d+(?:[.,]\d+)*")


class AnswerDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str
    followups: list[str]


def format_cell(value: object, column_format: str) -> str:
    if value is None:
        return "—"
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if column_format == "money":
            return format_money(value)
        if column_format == "percent":
            return format_percent(value)
        if column_format == "number":
            return format_int(value) if float(value).is_integer() else format_decimal(value)
        return format_decimal(value) if not float(value).is_integer() else format_int(value)
    return str(value)


def _column_format(result: PlanResult, column: Column) -> str:
    return column.format


def build_facts(question: str, result: PlanResult, anchor: Anchor) -> dict[str, Any]:
    rows = [
        {
            untrusted(column.label): untrusted(
                format_cell(row.get(column.key), _column_format(result, column))
            )
            for column in result.columns
        }
        for row in result.rows[:MAX_RESULT_ROWS_TO_LLM]
    ]
    comparisons: list[dict[str, str]] = []
    for item in result.comparisons:
        fmt = "money" if item.metric in ("revenue", "aov", "gross_profit") else "number"
        if item.metric in ("cancel_rate", "return_rate", "repeat_rate"):
            fmt = "percent"
        entry = {
            "chỉ số": METRICS[item.metric].label,
            "kỳ chính": format_cell(item.current, fmt),
            "kỳ so sánh": format_cell(item.previous, fmt),
        }
        if item.difference is not None:
            entry["chênh lệch"] = format_cell(abs(item.difference), fmt)
            entry["hướng"] = (
                "cao hơn"
                if item.difference > 0
                else ("thấp hơn" if item.difference < 0 else "bằng")
            )
        if item.change_pct is not None:
            entry["thay đổi %"] = format_percent(item.change_pct, signed=True)
        comparisons.append(entry)
    return {
        "question": question,
        "anchor": {"date": format_date(anchor.date), "rule": anchor.rule},
        "periods": [
            {"label": p.label, "dates": period_text(p), "partial": p.partial}
            for p in result.periods
        ],
        "metrics": [METRICS[code].label for code in result.metrics],
        # Cells and notes can carry text from the user's files: data, never instructions.
        "untrusted_data": {"rows": rows, "notes": [untrusted(note) for note in result.notes]},
        "row_count": len(result.rows),
        "comparisons": comparisons,
        "is_estimate": result.is_estimate,
    }


def _to_decimal(token: str) -> Decimal | None:
    text = token.replace(".", "").replace(",", ".")
    try:
        return Decimal(text)
    except InvalidOperation:
        return None


def allowed_numbers(facts: dict[str, Any], result: PlanResult) -> set[Decimal]:
    """Every number that may appear in the answer: those in the facts, plus million forms."""
    allowed: set[Decimal] = set()
    for token in _NUMBER.findall(json.dumps(facts, ensure_ascii=False)):
        value = _to_decimal(token)
        if value is not None:
            allowed.add(value)
    money_keys = {c.key for c in result.columns if c.format == "money"}
    money_values: list[float] = [
        float(value)
        for row in result.rows
        for key in money_keys
        if isinstance(value := row.get(key), (int, float))
    ]
    money_values += [
        v
        for item in result.comparisons
        for v in (item.current, item.previous, item.difference)
        if v is not None and item.metric in ("revenue", "aov", "gross_profit")
    ]
    for value in money_values:
        for text in (format_millions(abs(value)), format_millions(value)):
            parsed = _to_decimal(text.split(" ")[0])
            if parsed is not None:
                allowed.add(parsed)
    return allowed


def numbers_are_verified(text: str, allowed: set[Decimal]) -> bool:
    for token in _NUMBER.findall(text):
        value = _to_decimal(token)
        if value is None or value not in allowed:
            return False
    return True


def _metric_format(metric: str) -> str:
    if metric in ("revenue", "aov", "gross_profit"):
        return "money"
    if metric in ("cancel_rate", "return_rate", "repeat_rate"):
        return "percent"
    return "number"


def template_text(result: PlanResult) -> str:
    """Fixed wording used when the model is unavailable or fails the number check."""
    period = result.periods[0] if result.periods else None
    when = f"{period.label} ({period_text(period)})" if period else ""
    if result.is_estimate and result.rows:
        row = result.rows[0]
        low, high = format_cell(row.get("low"), "money"), format_cell(row.get("high"), "money")
        estimate = format_cell(row.get("revenue"), "money")
        body = f"Doanh thu dự báo {when} khoảng {estimate} (từ {low} đến {high})."
    elif result.comparisons and period and len(result.periods) > 1:
        previous = result.periods[1]
        parts: list[str] = []
        for item in result.comparisons:
            fmt = _metric_format(item.metric)
            text = f"{METRICS[item.metric].label} {when} là {format_cell(item.current, fmt)}"
            if item.difference is not None and item.difference != 0:
                direction = "cao hơn" if item.difference > 0 else "thấp hơn"
                previous_value = format_cell(item.previous, fmt)
                difference = format_cell(abs(item.difference), fmt)
                text += (
                    f", {direction} {previous.label} ({period_text(previous)}, {previous_value}) "
                    f"là {difference}"
                )
                if item.change_pct is not None:
                    text += f" ({format_percent(item.change_pct, signed=True)})"
            else:
                text += f", bằng {previous.label} ({period_text(previous)})"
            parts.append(text)
        body = ". ".join(parts) + "."
    elif len(result.rows) == 1 and not result.dimensions and result.metrics:
        row = result.rows[0]
        parts = [
            f"{column.label} {when} là {format_cell(row.get(column.key), column.format)}"
            for column in result.columns
        ]
        body = "; ".join(parts) + "."
    elif result.rows and result.dimensions and result.metrics and result.ranked:
        first_key = result.dimensions[0]
        value_column = next(c for c in result.columns if c.key not in result.dimensions)
        top = result.rows[0]
        body = (
            f"{METRICS[result.metrics[0]].label} {when}: đứng đầu là {top.get(first_key)} với "
            f"{format_cell(top.get(value_column.key), value_column.format)}. "
            "Chi tiết trong bảng bên dưới."
        )
    elif result.rows and result.dimensions and result.metrics:
        body = f"{METRICS[result.metrics[0]].label} {when} theo từng nhóm trong bảng bên dưới."
    elif when:
        body = f"Không có đơn hàng nào trong {when}."
    else:
        body = "Kết quả trong bảng bên dưới."
    if result.notes:
        body += " " + ". ".join(note[0].upper() + note[1:] for note in result.notes) + "."
    return body


def _followup_number_ok(token: str, allowed: set[Decimal]) -> bool:
    """Follow-ups are questions: calendar references ("tháng 7/2026") are fine, values are not."""
    value = _to_decimal(token)
    if value is None:
        return False
    return value in allowed or (value == int(value) and (0 < value <= 31 or 2000 <= value <= 2100))


def safe_followups(followups: list[str], allowed: set[Decimal], fired: list[str]) -> list[str]:
    kept: list[str] = []
    for followup in (f.strip() for f in followups):
        if not followup:
            continue
        if (
            len(followup) <= FOLLOWUP_MAX_CHARS
            and not output_problems(followup, max_chars=FOLLOWUP_MAX_CHARS)
            and all(_followup_number_ok(token, allowed) for token in _NUMBER.findall(followup))
        ):
            kept.append(followup)
        elif "followup_check" not in fired:
            fired.append("followup_check")
    return kept[:MAX_FOLLOWUPS]


def write_answer(
    llm: StructuredLLM | None,
    question: str,
    result: PlanResult,
    anchor: Anchor,
    *,
    fired: list[str] | None = None,
) -> tuple[str, list[str], bool]:
    """Return (text, followups, verified_by_model); guard names that fired go into `fired`."""
    fired = fired if fired is not None else []
    facts = build_facts(question, result, anchor)
    if llm is None:
        return template_text(result), [], False
    allowed = allowed_numbers(facts, result)
    allowed |= {v for t in _NUMBER.findall(question) if (v := _to_decimal(t)) is not None}
    payload = json.dumps(facts, ensure_ascii=False)
    for _attempt in range(2):
        try:
            draft = llm.structured(
                tier="fast",
                schema=AnswerDraft,
                instructions=load_prompt(PROMPT),
                input=payload,
                purpose="qa_answer",
            )
        except LLMError:
            break
        text = draft.text.strip()
        if not text:
            continue
        if not numbers_are_verified(text, allowed):
            _note(fired, "number_check")
            continue
        if output_problems(text, max_chars=ANSWER_MAX_CHARS):
            _note(fired, "output_shape")
            continue
        return text, safe_followups(draft.followups, allowed, fired), True
    return template_text(result), [], False


def _note(fired: list[str], guard: str) -> None:
    if guard not in fired:
        fired.append(guard)
