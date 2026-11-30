from typing import Any

import pytest

from eval.scoring import numbers_in_text, score


def _answer(
    text: str, periods: list[tuple[str, str]] | None = None, **extra: Any
) -> dict[str, Any]:
    trace = (
        {"periods": [{"label": "x", "start": s, "end": e, "partial": False} for s, e in periods]}
        if periods
        else None
    )
    return {"kind": "answer", "text": text, "trace": trace, "visual": None, **extra}


def _expected(**fields: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "kinds": ["answer"],
        "period": None,
        "comparePeriod": None,
        "values": [],
        "valueKind": "number",
        "top": None,
    }
    base.update(fields)
    return base


AUG = {"start": "2026-08-01", "end": "2026-08-31"}


@pytest.mark.parametrize(
    ("text", "numbers"),
    [
        ("là 421.295.000đ (+17,0%)", [421295000.0, 17.0]),
        ("khoảng 0,5 triệu", [500000.0]),
        ("5 trà sữa", [5.0]),
        ("01/08/2026", [1.0, 8.0, 2026.0]),
    ],
)
def test_numbers_are_read_in_vietnamese_format(text: str, numbers: list[float]) -> None:
    assert numbers_in_text(text) == numbers


def test_correct_answer_needs_the_value_and_the_period() -> None:
    expected = _expected(period=AUG, values=[421295000])
    assert score(
        expected, _answer("Doanh thu là 421.295.000đ.", [("2026-08-01", "2026-08-31")])
    ).correct
    wrong_period = score(expected, _answer("421.295.000đ", [("2026-07-01", "2026-07-31")]))
    assert not wrong_period.correct and "period" in wrong_period.reasons[0]
    wrong_value = score(expected, _answer("420.000.000đ", [("2026-08-01", "2026-08-31")]))
    assert not wrong_value.correct


def test_tolerance_is_one_in_a_thousand_or_one_dong() -> None:
    expected = _expected(values=[1_000_000])
    assert score(expected, _answer("1.000.900đ")).correct
    assert not score(expected, _answer("1.001.100đ")).correct
    assert score(_expected(values=[2]), _answer("3")).correct


def test_percentages_compare_at_display_precision() -> None:
    expected = _expected(values=[17.04], valueKind="percent")
    assert score(expected, _answer("tăng +17,0%")).correct
    assert not score(expected, _answer("tăng +17,2%")).correct


def test_values_can_come_from_the_table() -> None:
    answer = _answer(
        "Theo kênh:",
        visual={"data": {"rows": [{"channel": "Cửa hàng", "revenue": 315329500.0}]}},
    )
    assert score(_expected(values=[315329500]), answer).correct


def test_top_item_is_the_first_row_or_named_in_the_text() -> None:
    table = _answer(
        "Top:", visual={"data": {"rows": [{"product": "Trà sữa trân châu (L)", "revenue": 1.0}]}}
    )
    assert score(_expected(top="tra sua tran chau (l)"), table).correct
    assert not score(_expected(top="Cà phê sữa (M)"), table).correct
    assert score(_expected(top="Thứ Ba"), _answer("Thứ Ba bán nhiều nhất")).correct


def test_no_data_questions_need_a_not_found_kind() -> None:
    expected = _expected(kinds=["no_data", "not_found"])
    assert score(expected, {"kind": "no_data", "text": "Dữ liệu chỉ có từ …"}).correct
    assert not score(expected, {"kind": "answer", "text": "0đ"}).correct


def test_summary_counts_system_errors_as_wrong() -> None:
    from eval.run import summarize

    results = [
        {"id": "a", "category": "lookup", "correct": True, "seconds": 1.0, "kind": "answer"},
        {"id": "b", "category": "lookup", "correct": False, "seconds": 9.0, "kind": "error"},
    ]
    summary = summarize(results)
    assert summary["accuracy"] == 50.0
    assert summary["systemErrors"] == 1
    assert summary["byCategory"]["lookup"] == {"questions": 2, "correct": 1, "accuracy": 50.0}
