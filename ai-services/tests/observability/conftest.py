from __future__ import annotations

import io
import json
import logging
from collections.abc import Callable, Iterator
from typing import Any

import pytest

from shopilot.observability.logs import JsonFormatter

LogLines = Callable[[], list[dict[str, Any]]]


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def raw_log() -> Iterator[io.StringIO]:
    """Everything logged through the root logger, as the JSON formatter writes it."""
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    previous = root.level
    root.addHandler(handler)
    root.setLevel(logging.INFO)
    try:
        yield stream
    finally:
        root.removeHandler(handler)
        root.setLevel(previous)


@pytest.fixture
def log_lines(raw_log: io.StringIO) -> LogLines:
    def read() -> list[dict[str, Any]]:
        return [json.loads(line) for line in raw_log.getvalue().splitlines() if line]

    return read
