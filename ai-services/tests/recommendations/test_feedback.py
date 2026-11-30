"""F12: "Không phù hợp" hides a recommendation until its signal changes (domains §9)."""

from typing import Any

import pytest

from shopilot.recommendations.feedback import Feedback, apply_feedback, signal_fingerprint


def item(value: int) -> dict[str, Any]:
    return {
        "id": "month-product_rising-1",
        "evidence": [{"label": "08/2026", "value": value, "format": "money", "question": "?"}],
        "feedback": None,
    }


SAME = signal_fingerprint(item(100))


@pytest.mark.parametrize(
    ("answer", "now", "shown", "feedback"),
    [
        (None, 100, True, None),
        (Feedback("not_relevant", SAME), 100, False, None),  # hidden while unchanged
        (Feedback("not_relevant", SAME), 130, True, None),  # the signal changed: shown again
        (Feedback("useful", SAME), 100, True, "useful"),
        (Feedback("useful", SAME), 130, True, None),  # a new signal has no answer yet
    ],
)
def test_apply_feedback(
    answer: Feedback | None, now: int, shown: bool, feedback: str | None
) -> None:
    answers = {} if answer is None else {"month-product_rising-1": answer}
    result = apply_feedback([item(now)], answers)
    assert bool(result) is shown
    if shown:
        assert result[0]["feedback"] == feedback
