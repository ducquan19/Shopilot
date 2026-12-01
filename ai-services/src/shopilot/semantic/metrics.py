"""The only definitions of the standard metrics (specs/domains.md §6, ADR-0005, ADR-0006).

Q&A, Overview and Recommendations all build their numbers with `metric_query`. Order-level
metrics read `v_orders`; when a question groups or filters by product or category, they read
`v_tx` (line amounts). `units_sold` and `gross_profit` always read `v_tx`.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from typing import Literal

from shopilot.semantic.views import LINES_VIEW, ORDERS_VIEW

MetricCode = Literal[
    "revenue",
    "order_count",
    "units_sold",
    "aov",
    "cancel_rate",
    "return_rate",
    "customer_count",
    "repeat_rate",
    "gross_profit",
]
Dimension = Literal["month", "day", "weekday", "channel", "product", "category", "customer"]

COMPLETED = "status = 'completed'"
LINE_DIMENSIONS: frozenset[Dimension] = frozenset({"product", "category"})
DIMENSIONS: dict[Dimension, str] = {
    "month": "strftime(event_date, '%Y-%m')",
    "day": "event_date",
    "weekday": "isodow(event_date)",
    "channel": "channel",
    "product": "product",
    "category": "category",
    "customer": "customer",
}


@dataclass(frozen=True)
class Metric:
    code: MetricCode
    label: str
    definition: str
    required_roles: tuple[str, ...]
    always_line_level: bool = False


METRICS: dict[MetricCode, Metric] = {
    metric.code: metric
    for metric in (
        Metric(
            "revenue",
            "Doanh thu",
            "Tổng tiền của các đơn hoàn thành, mỗi đơn tính một lần. Theo sản phẩm: tổng thành "
            "tiền của các món trong đơn hoàn thành.",
            ("amount",),
        ),
        Metric(
            "order_count",
            "Số đơn",
            "Số đơn hoàn thành khác nhau.",
            (),
        ),
        Metric(
            "units_sold",
            "Số lượng bán",
            "Tổng số lượng của các dòng hàng trong đơn hoàn thành.",
            ("quantity",),
            always_line_level=True,
        ),
        Metric(
            "aov",
            "Giá trị đơn trung bình",
            "Doanh thu chia cho số đơn hoàn thành.",
            ("amount",),
        ),
        Metric(
            "cancel_rate",
            "Tỷ lệ hủy",
            "Số đơn đã hủy chia cho tổng số đơn.",
            ("status",),
        ),
        Metric(
            "return_rate",
            "Tỷ lệ trả hàng",
            "Số đơn trả hàng chia cho tổng số đơn hoàn thành và trả hàng.",
            ("status",),
        ),
        Metric(
            "customer_count",
            "Số khách hàng",
            "Số khách hàng khác nhau có đơn hoàn thành.",
            ("customer",),
        ),
        Metric(
            "repeat_rate",
            "Tỷ lệ khách quay lại",
            "Số khách có từ 2 đơn hoàn thành trở lên trong kỳ chia cho số khách hàng.",
            ("customer",),
        ),
        Metric(
            "gross_profit",
            "Lợi nhuận gộp",
            "Tổng thành tiền trừ tổng (số lượng × giá vốn) của các dòng hàng có giá vốn trong "
            "đơn hoàn thành.",
            ("quantity", "cost"),
            always_line_level=True,
        ),
    )
}


def is_line_level(code: MetricCode, dimensions: Sequence[Dimension], line_filter: bool) -> bool:
    return (
        METRICS[code].always_line_level
        or line_filter
        or bool(LINE_DIMENSIONS.intersection(dimensions))
    )


def _value_sql(code: MetricCode, line_level: bool) -> str:
    order = "(sales_set || '|' || record_id)"
    if line_level:
        orders_all = f"count(DISTINCT {order})"
        orders_done = f"count(DISTINCT {order}) FILTER (WHERE {COMPLETED})"
        revenue = f"sum(line_amount) FILTER (WHERE {COMPLETED})"

        def count_status(status: str) -> str:
            return f"count(DISTINCT {order}) FILTER (WHERE status = '{status}')"
    else:
        orders_all = "count(*)"
        orders_done = f"count(*) FILTER (WHERE {COMPLETED})"
        revenue = f"sum(order_amount) FILTER (WHERE {COMPLETED})"

        def count_status(status: str) -> str:
            return f"count(*) FILTER (WHERE status = '{status}')"

    match code:
        case "revenue":
            return f"coalesce({revenue}, 0)"
        case "order_count":
            return orders_done
        case "units_sold":
            return f"coalesce(sum(quantity) FILTER (WHERE {COMPLETED}), 0)"
        case "aov":
            return f"{revenue} / nullif({orders_done}, 0)"
        case "cancel_rate":
            return f"100.0 * {count_status('cancelled')} / nullif({orders_all}, 0)"
        case "return_rate":
            returned = count_status("returned")
            return f"100.0 * {returned} / nullif({orders_done} + {returned}, 0)"
        case "customer_count":
            return f"count(DISTINCT customer) FILTER (WHERE {COMPLETED} AND customer IS NOT NULL)"
        case "gross_profit":
            return (
                "coalesce(sum(line_amount - round(quantity * cost)) "
                f"FILTER (WHERE {COMPLETED} AND cost IS NOT NULL), 0)"
            )
        case "repeat_rate":
            raise ValueError("repeat_rate is built by metric_query")


def period_filter(start: date, end: date) -> str:
    return f"event_date BETWEEN DATE '{start.isoformat()}' AND DATE '{end.isoformat()}'"


def metric_query(
    code: MetricCode,
    *,
    where: str = "TRUE",
    dimensions: Sequence[Dimension] = (),
    line_filter: bool = False,
) -> str:
    """SQL returning one row per dimension combination, with the dimension columns and `value`.

    `where` is built by code from resolved periods and validated filters, never by the LLM.
    `line_filter` is true when `where` filters on `product` or `category`.
    """
    line_level = is_line_level(code, dimensions, line_filter)
    if code == "repeat_rate" and line_level:
        raise ValueError("repeat_rate is an order-level metric")
    view = LINES_VIEW if line_level else ORDERS_VIEW
    keys = [f"{DIMENSIONS[d]} AS {d}" for d in dimensions]
    group = f" GROUP BY {', '.join(DIMENSIONS[d] for d in dimensions)}" if dimensions else ""
    order = f" ORDER BY {', '.join(dimensions)}" if dimensions else ""
    if code == "repeat_rate":
        inner_keys = ", ".join([*keys, "customer"])
        inner_group = ", ".join([*(DIMENSIONS[d] for d in dimensions), "customer"])
        outer_keys = "".join(f"{d}, " for d in dimensions)
        outer_group = f" GROUP BY {', '.join(dimensions)}" if dimensions else ""
        return (
            f"SELECT {outer_keys}100.0 * count(*) FILTER (WHERE n >= 2) / nullif(count(*), 0) "
            f"AS value FROM (SELECT {inner_keys}, count(*) AS n FROM {ORDERS_VIEW} "
            f"WHERE ({where}) AND {COMPLETED} AND customer IS NOT NULL GROUP BY {inner_group})"
            f"{outer_group}{order}"
        )
    select = ", ".join([*keys, f"{_value_sql(code, line_level)} AS value"])
    return f"SELECT {select} FROM {view} WHERE {where}{group}{order}"


def channels_without_cost_query(where: str = "TRUE") -> str:
    """Channels whose completed lines have no cost: named in gross-profit answers (§6)."""
    return (
        f"SELECT DISTINCT channel FROM {LINES_VIEW} WHERE ({where}) AND {COMPLETED} "
        "AND cost IS NULL ORDER BY channel"
    )


def orders_with_extra_amount_query(where: str = "TRUE", *, line_filter: bool = False) -> str:
    """Completed orders whose total includes amounts no line carries (product-level note, §6).

    With `line_filter`, `where` filters lines (product, category) and selects their orders.
    """
    if line_filter:
        where = (
            f"(sales_set, record_id) IN (SELECT sales_set, record_id FROM {LINES_VIEW} "
            f"WHERE {where})"
        )
    return (
        f"SELECT count(*) FROM {ORDERS_VIEW} WHERE ({where}) AND {COMPLETED} AND extra_amount > 0"
    )


# ── signal inputs (§9). Same definitions as the metrics above. ──


def last_sale_query() -> str:
    """Last completed sale date per product (slow mover)."""
    return (
        f"SELECT product, max(event_date) AS value FROM {LINES_VIEW} "
        f"WHERE {COMPLETED} AND product IS NOT NULL GROUP BY product ORDER BY product"
    )


def product_return_counts_query(where: str = "TRUE") -> str:
    """Per product: completed orders and returned orders containing it (high returns)."""
    order = "(sales_set || '|' || record_id)"
    return (
        f"SELECT product, count(DISTINCT {order}) FILTER (WHERE {COMPLETED}) AS completed, "
        f"count(DISTINCT {order}) FILTER (WHERE status = 'returned') AS returned "
        f"FROM {LINES_VIEW} WHERE ({where}) AND product IS NOT NULL GROUP BY product "
        "ORDER BY product"
    )


def small_orders_query(where: str = "TRUE") -> str:
    """Completed orders below half the AOV, all completed orders, and the AOV (small orders)."""
    return (
        f"WITH done AS (SELECT order_amount FROM {ORDERS_VIEW} WHERE ({where}) AND {COMPLETED}), "
        "aov AS (SELECT coalesce(sum(order_amount), 0) / nullif(count(*), 0) AS value FROM done) "
        "SELECT count(*) FILTER (WHERE order_amount < 0.5 * (SELECT value FROM aov)), count(*), "
        "(SELECT value FROM aov) FROM done"
    )


def returning_customers_query(where: str = "TRUE") -> str:
    """Revenue from customers with ≥ 2 completed orders, and all revenue with a customer."""
    return (
        "SELECT coalesce(sum(revenue) FILTER (WHERE n >= 2), 0), coalesce(sum(revenue), 0) "
        "FROM (SELECT customer, count(*) AS n, coalesce(sum(order_amount), 0) AS revenue "
        f"FROM {ORDERS_VIEW} WHERE ({where}) AND {COMPLETED} AND customer IS NOT NULL "
        "GROUP BY customer)"
    )
