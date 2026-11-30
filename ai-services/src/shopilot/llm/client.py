"""Shared OpenAI Responses API client with structured output."""

import logging
import os
from functools import lru_cache

from openai import OpenAI, OpenAIError
from openai.types.responses import ResponseInputItemParam
from pydantic import BaseModel

logger = logging.getLogger(__name__)


class LLMConfigurationError(RuntimeError):
    """Raised when the shared LLM client is not configured."""


LLMCallError = OpenAIError


@lru_cache(maxsize=1)
def _client() -> OpenAI:
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise LLMConfigurationError("OPENAI_API_KEY must be configured")
    return OpenAI(api_key=api_key, timeout=20.0, max_retries=1)


def structured[StructuredModel: BaseModel](
    *,
    model: str,
    schema: type[StructuredModel],
    messages: list[ResponseInputItemParam],
) -> StructuredModel:
    """Call the Responses API and return its schema-validated parsed result."""
    response = _client().responses.parse(model=model, input=messages, text_format=schema)
    if response.output_parsed is None:
        raise ValueError("The LLM response did not contain structured output")
    if response.usage is not None:
        logger.info(
            "LLM call completed",
            extra={
                "model": model,
                "input_tokens": response.usage.input_tokens,
                "output_tokens": response.usage.output_tokens,
            },
        )
    return response.output_parsed
