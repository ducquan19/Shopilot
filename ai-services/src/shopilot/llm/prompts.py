"""Versioned prompt files in `ai-services/prompts/` (AGENTS.md: no inline prompt strings)."""

from __future__ import annotations

from functools import cache
from pathlib import Path

PROMPTS_DIR = Path(__file__).resolve().parents[3] / "prompts"


@cache
def load_prompt(name: str) -> str:
    """Load `prompts/<name>.md`, e.g. `qa_plan.v1`."""
    return (PROMPTS_DIR / f"{name}.md").read_text(encoding="utf-8")
