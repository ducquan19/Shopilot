"""The only OpenAI entry point (ADR-0002): timeout 20 s, 1 retry, token usage logged.

Every call also checks the daily token budget and caps input and output size (ADR-0011).
"""

from __future__ import annotations

import logging
import time
from pathlib import Path
from typing import Literal, Protocol, TypeVar

from openai import OpenAI, OpenAIError
from pydantic import BaseModel, ValidationError

from shopilot.config import Settings
from shopilot.llm.budget import BudgetExhausted, TokenBudget, budget_path, shared_budget
from shopilot.observability.logs import log_event

LOGGER = logging.getLogger("shopilot.llm")
TIMEOUT_SECONDS = 20.0
MAX_RETRIES = 1
MAX_INPUT_CHARS = 30_000
DEFAULT_MAX_OUTPUT_TOKENS = 1500
# Room for the reply plus the model's own reasoning tokens; a cut reply is an LLMError.
MAX_OUTPUT_TOKENS: dict[str, int] = {
    "qa_plan": 2000,
    "qa_answer": 1500,
    "column_role_detection": 2000,
}

Tier = Literal["strong", "fast"]
SchemaT = TypeVar("SchemaT", bound=BaseModel)


class LLMError(RuntimeError):
    """The model call failed or returned nothing usable."""


class LLMBudgetExceeded(LLMError):
    """Today's token budget is used up; no model was called."""


class StructuredLLM(Protocol):
    def structured(
        self, *, tier: Tier, schema: type[SchemaT], instructions: str, input: str, purpose: str
    ) -> SchemaT: ...


class OpenAIStructuredLLM:
    def __init__(
        self,
        settings: Settings,
        budget: TokenBudget | None = None,
        sdk: OpenAI | None = None,
    ) -> None:
        if not settings.openai_api_key:
            raise LLMError("OPENAI_API_KEY is not configured")
        self._client = sdk or OpenAI(
            api_key=settings.openai_api_key, timeout=TIMEOUT_SECONDS, max_retries=MAX_RETRIES
        )
        self._budget = budget or shared_budget(
            budget_path(Path(settings.data_root)), settings.llm_daily_token_budget
        )
        self._models: dict[Tier, str] = {
            "strong": settings.openai_model_strong,
            "fast": settings.openai_model_fast,
        }

    def structured(
        self, *, tier: Tier, schema: type[SchemaT], instructions: str, input: str, purpose: str
    ) -> SchemaT:
        model = self._models[tier]
        if not model:
            raise LLMError(f"model for tier {tier} is not configured")
        if len(input) > MAX_INPUT_CHARS:
            raise LLMError("model input too long")
        try:
            self._budget.check()
        except BudgetExhausted as error:
            raise LLMBudgetExceeded("daily token budget used up") from error
        started = time.perf_counter()
        try:
            response = self._client.responses.parse(
                model=model,
                instructions=instructions,
                input=input,
                text_format=schema,
                max_output_tokens=MAX_OUTPUT_TOKENS.get(purpose, DEFAULT_MAX_OUTPUT_TOKENS),
            )
        except (OpenAIError, ValidationError) as error:
            log_event(
                LOGGER,
                "llm.call",
                level=logging.WARNING,
                purpose=purpose,
                model=model,
                ms=round((time.perf_counter() - started) * 1000),
                ok=False,
                error_type=type(error).__name__,
            )
            raise LLMError("model call failed") from error
        usage = response.usage
        if usage:
            self._budget.add(usage.input_tokens + usage.output_tokens)
        log_event(
            LOGGER,
            "llm.call",
            purpose=purpose,
            model=model,
            ms=round((time.perf_counter() - started) * 1000),
            tokens_in=usage.input_tokens if usage else None,
            tokens_out=usage.output_tokens if usage else None,
            ok=True,
        )
        parsed = response.output_parsed
        if parsed is None:
            raise LLMError("model returned no parsed output")
        return parsed
