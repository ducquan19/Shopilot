import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from scripts import build_expected  # noqa: E402
from scripts.build_expected import Line, Order  # noqa: E402

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "sample-pos"


def _order(order_id: str, amount: int, status: str = "completed") -> Order:
    return Order(order_id, date(2026, 8, 1), status, None, amount, "Cửa hàng")


def test_gap_is_order_amount_minus_line_amounts() -> None:
    orders = [_order("A", 105_000), _order("B", 45_000)]
    lines = [Line("A", "x", 1, 90_000, None), Line("B", "y", 1, 45_000, None)]
    assert build_expected.order_gaps(orders, lines) == {"A": 15_000, "B": 0}


def test_excluded_gap_is_subtracted_only_when_it_matches_exactly() -> None:
    orders = [_order("A", 105_000), _order("B", 40_000)]
    changed = build_expected.apply_excluded_gaps(orders, {"A": 15_000, "B": -5_000}, {15_000})
    assert changed == 1
    assert [order.amount for order in orders] == [90_000, 40_000]


def test_fixture_follows_domains_rules() -> None:
    result = build_expected.build(FIXTURE)
    assert result["rulesApplied"] == {
        "duplicateLinesDropped": 1,
        "ordersWithExcludedGap": 1,
        "excludedGaps": [15_000],
    }
    august = result["monthly"][0]
    assert august["month"] == "2026-08"
    # ORD1 105.000 − 15.000 fee; ORD3 keeps its order-level discount; ORD2 is cancelled.
    assert august["revenue"] == 90_000 + 45_000
    assert august["orderCount"] == 2
    assert august["lineRevenue"] == 45_000 + 45_000 + 50_000
    assert august["unitsSold"] == 4
    assert august["grossProfit"] == 140_000 - (13_000 + 15_000 + 2 * 7_000)
    assert august["cancelRate"] == round(100 / 3, 2)
    assert august["customerCount"] == 1
    products = {row["product"]: row["revenue"] for row in result["productMonthly"]}
    assert products == {"Trà sữa (M)": 45_000, "Trà sữa (L)": 45_000, "Cà phê (M)": 50_000}


def test_output_is_deterministic(tmp_path: Path) -> None:
    for name in FIXTURE.iterdir():
        (tmp_path / name.name).write_bytes(name.read_bytes())
    build_expected.main(["build_expected.py", str(tmp_path)])
    first = (tmp_path / "expected.json").read_bytes()
    build_expected.main(["build_expected.py", str(tmp_path)])
    assert (tmp_path / "expected.json").read_bytes() == first
