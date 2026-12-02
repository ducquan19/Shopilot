"""Daily OpenAI token budget shared by every model call (ADR-0011, specs/domains.md §11).

The count survives restarts in a small JSON file. A read or write failure never fails a request:
it is logged and the in-memory count carries on.
"""

from __future__ import annotations

import json
import logging
import os
import threading
from collections.abc import Callable
from datetime import date, datetime
from functools import cache
from pathlib import Path
from typing import cast
from zoneinfo import ZoneInfo

from shopilot.observability.logs import log_event

LOGGER = logging.getLogger("shopilot.llm.budget")
TIMEZONE = ZoneInfo("Asia/Ho_Chi_Minh")
WARN_SHARE = 0.8


class BudgetExhausted(Exception):
    """Today's token budget is used up."""


def _today() -> date:
    return datetime.now(TIMEZONE).date()


class TokenBudget:
    def __init__(self, path: Path, limit: int, today: Callable[[], date] = _today) -> None:
        self._path = path
        self._limit = limit
        self._today = today
        self._lock = threading.Lock()
        loaded = self._load()
        self._day: date = loaded[0]
        self._used: int = loaded[1]
        self._warned = self._used >= limit * WARN_SHARE
        self._exhausted_logged = self._used >= limit

    def _load(self) -> tuple[date, int]:
        today = self._today()
        try:
            raw: object = json.loads(self._path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return today, 0
        except (OSError, ValueError) as error:
            log_event(
                LOGGER,
                "error",
                level=logging.ERROR,
                message="Token budget file unreadable; counting from 0",
                error_type=type(error).__name__,
            )
            return today, 0
        if isinstance(raw, dict):
            stored = cast(dict[str, object], raw)
            used = stored.get("used")
            if stored.get("date") == today.isoformat() and isinstance(used, int) and used >= 0:
                return today, used
        return today, 0

    def _roll(self) -> None:
        today = self._today()
        if today != self._day:
            self._day, self._used = today, 0
            self._warned = self._exhausted_logged = False

    def _save(self) -> None:
        temporary = self._path.with_suffix(".tmp")
        try:
            temporary.write_text(
                json.dumps({"date": self._day.isoformat(), "used": self._used}), encoding="utf-8"
            )
            os.replace(temporary, self._path)
        except OSError as error:
            log_event(
                LOGGER,
                "error",
                level=logging.ERROR,
                message="Token budget file not saved",
                error_type=type(error).__name__,
            )

    @property
    def used(self) -> int:
        with self._lock:
            self._roll()
            return self._used

    def check(self) -> None:
        with self._lock:
            self._roll()
            if self._used >= self._limit:
                raise BudgetExhausted

    def add(self, tokens: int) -> None:
        with self._lock:
            self._roll()
            self._used += max(tokens, 0)
            self._save()
            if not self._warned and self._used >= self._limit * WARN_SHARE:
                self._warned = True
                if self._used < self._limit:
                    self._log("warn_80", logging.WARNING)
            if not self._exhausted_logged and self._used >= self._limit:
                self._warned = self._exhausted_logged = True
                self._log("exhausted", logging.ERROR)

    def _log(self, state: str, level: int) -> None:
        log_event(
            LOGGER, "llm.budget", level=level, used=self._used, limit=self._limit, state=state
        )


@cache
def shared_budget(path: Path, limit: int) -> TokenBudget:
    """One budget per file and process: every client counts against the same total."""
    return TokenBudget(path, limit)


def budget_path(data_root: Path) -> Path:
    """Under /data/workspaces, the only writable volume of ai-services in production."""
    return data_root / "workspaces" / ".llm_usage.json"
