"""One JSON object per log line, with request context (ADR-0011).

Only whitelisted fields reach the output, so a stray `extra={"rows": ...}` can never put user data
in the logs. Never add a field that can hold cell values, query results or model output text.
"""

from __future__ import annotations

import json
import logging
import re
import sys
import time
import traceback
import uuid
from collections.abc import Awaitable, Callable
from contextvars import ContextVar
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from starlette.requests import Request
from starlette.responses import Response

SERVICE = "ai-services"
TIMEZONE = ZoneInfo("Asia/Ho_Chi_Minh")

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)
workspace_id_var: ContextVar[str | None] = ContextVar("workspace_id", default=None)

# Catalog fields (design doc §5.1) plus the id/count/status fields existing events already use.
ALLOWED_FIELDS: frozenset[str] = frozenset(
    {
        # http
        "method",
        "route",
        "status",
        "ms",
        # qa
        "question",
        "outcome",
        "guards",
        "guard",
        "action",
        "tokens_in",
        "tokens_out",
        # llm
        "purpose",
        "model",
        "ok",
        "used",
        "limit",
        "state",
        # errors
        "error_type",
        "message",
        # existing import / catalog / rules events
        "workspace_id",
        "batch_id",
        "table_ids",
        "rule_ids",
        "reason",
        "sales_sets",
        "suggested_groups",
        "requires_confirmation",
        "count",
        "removed",
    }
)

_LEVELS = {"WARNING": "warn", "CRITICAL": "error"}
_RESERVED = frozenset(vars(logging.makeLogRecord({})).keys()) | {"message", "asctime"}
_UUID = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
_WORKSPACE_PATH = re.compile(r"^/internal/v1/workspaces/([0-9a-fA-F-]{36})(?:/|$)")


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        fields: dict[str, Any] = vars(record)
        event = fields.get("event")
        line: dict[str, Any] = {
            "ts": datetime.fromtimestamp(record.created, TIMEZONE).isoformat(
                timespec="milliseconds"
            ),
            "level": _LEVELS.get(record.levelname, record.levelname.lower()),
            "service": SERVICE,
            "logger": record.name,
            "event": event if isinstance(event, str) else record.getMessage(),
        }
        request_id = request_id_var.get()
        if request_id is not None:
            line["request_id"] = request_id
        workspace_id = workspace_id_var.get()
        if workspace_id is not None:
            line["workspace_id"] = workspace_id
        message = fields.get("log_message")
        if isinstance(message, str):
            line["message"] = message
        for key, value in fields.items():
            if key in ALLOWED_FIELDS and key not in _RESERVED and key not in line:
                line[key] = value
        if record.exc_info and record.exc_info[0] is not None:
            line["error_type"] = record.exc_info[0].__name__
            line["stack"] = "".join(traceback.format_exception(*record.exc_info))
        return json.dumps(line, ensure_ascii=False, default=str)


def configure_logging(level: str = "INFO") -> None:
    """Send every logger to one JSON stdout handler. Safe to call more than once."""
    root = logging.getLogger()
    for handler in list(root.handlers):
        if getattr(handler, "_shopilot", False):
            root.removeHandler(handler)
    # Log lines carry Vietnamese text; a cp1252 stdout (Windows redirect) would drop them.
    reconfigure = getattr(sys.stdout, "reconfigure", None)
    if callable(reconfigure) and (sys.stdout.encoding or "").lower().replace("-", "") != "utf8":
        try:
            reconfigure(encoding="utf-8", errors="backslashreplace")
        except (ValueError, OSError):
            pass
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    handler._shopilot = True  # type: ignore[attr-defined]
    root.addHandler(handler)
    root.setLevel(level.upper())
    for name in ("uvicorn", "uvicorn.error"):
        uvicorn_logger = logging.getLogger(name)
        uvicorn_logger.handlers.clear()
        uvicorn_logger.propagate = True
    logging.getLogger("uvicorn.access").disabled = True
    # httpx logs every outgoing request (OpenAI calls) at INFO; llm.call already covers them.
    logging.getLogger("httpx").setLevel(logging.WARNING)


def log_event(
    logger: logging.Logger,
    event: str,
    *,
    level: int = logging.INFO,
    exc_info: bool = False,
    **fields: object,
) -> None:
    """Log a catalog event. Unknown field names are dropped, never raised."""
    extra: dict[str, object] = {"event": event}
    for key, value in fields.items():
        if key == "message":
            extra["log_message"] = value
        elif key in ALLOWED_FIELDS and key not in _RESERVED:
            extra[key] = value
    logger.log(level, event, extra=extra, exc_info=exc_info)


def request_id_from(header: str | None) -> str:
    if header is not None and _UUID.match(header):
        return header
    return str(uuid.uuid4())


_HTTP_LOGGER = logging.getLogger("shopilot.http")


async def request_context(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    """Set request/workspace ids for every log line of this request; log `http.request`."""
    request_id = request_id_from(request.headers.get("x-request-id"))
    match = _WORKSPACE_PATH.match(request.url.path)
    request_token = request_id_var.set(request_id)
    workspace_token = workspace_id_var.set(match.group(1) if match else None)
    started = time.perf_counter()
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        response.headers["X-Request-ID"] = request_id
        return response
    finally:
        route = request.scope.get("route")
        log_event(
            _HTTP_LOGGER,
            "http.request",
            method=request.method,
            route=getattr(route, "path", request.url.path),
            status=status,
            ms=round((time.perf_counter() - started) * 1000),
        )
        request_id_var.reset(request_token)
        workspace_id_var.reset(workspace_token)
