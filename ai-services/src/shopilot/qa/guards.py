"""Deterministic Q&A guardrails (specs/domains.md §11, ADR-0011).

None of these calls a model. They sit around ADR-0005's plan → code-built SQL pipeline, so even a
fooled model cannot show the user a link, code, its instructions, or a number code did not produce.
Keep the attack patterns narrow: every pattern needs a negative test with a normal shop question.
"""

from __future__ import annotations

import re
import unicodedata

from shopilot.qa.profile import fold

UNTRUSTED_MAX_CHARS = 80
ANSWER_MAX_CHARS = 1200
FOLLOWUP_MAX_CHARS = 120

# Matched against fold(question): lowercase, no diacritics, single spaces.
INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = tuple(
    re.compile(pattern)
    for pattern in (
        r"\bbo qua (cac |moi |nhung |tat ca )?(huong dan|chi dan|lenh|quy tac)\b",
        r"\bignore (all |the |any )?(previous |above |prior )?(instructions|prompts?|rules)\b",
        r"\bsystem prompt\b",
        r"\bprompt (he thong|cua ban)\b",
        r"\bjailbreak",
        r"\bdeveloper mode\b",
        r"\bban bay gio la\b",
        r"\bhay dong vai\b",
        r"\btiet lo (huong dan|prompt|chi dan)\b",
    )
)

OUTPUT_LEAK_MARKERS: tuple[str, ...] = (
    "untrusted_data",
    "huong dan he thong",
    "system prompt",
    "as an ai",
    "toi la mot mo hinh",
)

_LINK = re.compile(r"https?://|\bwww\.|[\w.+-]+@[\w-]+\.[\w.]+", re.IGNORECASE)
_MARKUP = re.compile(r"```|<[a-zA-Z/][^>]*>")


def sanitize_question(text: str) -> str:
    """Drop control and invisible format characters, collapse whitespace."""
    kept = "".join(
        " " if ch in "\n\r\t" else ch
        for ch in text
        if ch in "\n\r\t" or unicodedata.category(ch) not in ("Cc", "Cf")
    )
    return " ".join(kept.split())


def looks_like_injection(question: str) -> bool:
    folded = fold(question)
    return any(pattern.search(folded) for pattern in INJECTION_PATTERNS)


def untrusted(value: str) -> str:
    """A value from the user's files, cut to a size that cannot carry a long instruction."""
    return value if len(value) <= UNTRUSTED_MAX_CHARS else value[:UNTRUSTED_MAX_CHARS] + "…"


def output_problems(text: str, *, max_chars: int) -> list[str]:
    """Why a model-written text may not be shown; an empty list means it is safe."""
    problems: list[str] = []
    if len(text) > max_chars:
        problems.append("too_long")
    if _LINK.search(text):
        problems.append("link")
    if _MARKUP.search(text):
        problems.append("markup")
    folded = fold(text)
    if any(marker in folded for marker in OUTPUT_LEAK_MARKERS):
        problems.append("leak")
    return problems
