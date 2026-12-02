"""The only OpenAI entry point (ADR-0002): timeout 20 s, 1 retry, token usage logged."""

from __future__ import annotations

import logging
import time
from typing import Literal, Protocol, TypeVar

from openai import OpenAI, OpenAIError
from pydantic import BaseModel

from shopilot.config import Settings
from shopilot.observability.logs import log_event

LOGGER = logging.getLogger("shopilot.llm")
TIMEOUT_SECONDS = 20.0
MAX_RETRIES = 1

Tier = Literal["strong", "fast"]
SchemaT = TypeVar("SchemaT", bound=BaseModel)


class LLMError(RuntimeError):
    """The model call failed or returned nothing usable."""


class StructuredLLM(Protocol):
    def structured(
        self, *, tier: Tier, schema: type[SchemaT], instructions: str, input: str, purpose: str
    ) -> SchemaT: ...


class OpenAIStructuredLLM:
    def __init__(self, settings: Settings) -> None:
        if not settings.openai_api_key:
            raise LLMError("OPENAI_API_KEY is not configured")
        self._client = OpenAI(
            api_key=settings.openai_api_key, timeout=TIMEOUT_SECONDS, max_retries=MAX_RETRIES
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
        started = time.perf_counter()
        try:
            response = self._client.responses.parse(
                model=model, instructions=instructions, input=input, text_format=schema
            )
        except OpenAIError as error:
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
