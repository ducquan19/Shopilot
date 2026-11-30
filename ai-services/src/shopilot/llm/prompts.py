"""Load versioned prompts stored under ai-services/prompts."""

from pathlib import Path

_PROMPT_DIRECTORY = Path(__file__).parents[3] / "prompts"


def load_prompt(name: str) -> str:
    """Read a named, versioned prompt from the repository prompt directory."""
    if not name.endswith(".md") or "/" in name or "\\" in name:
        raise ValueError("Prompt name must be a Markdown filename")
    return (_PROMPT_DIRECTORY / name).read_text(encoding="utf-8")
