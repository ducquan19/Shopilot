"""Input of the semantic layer: which tables and columns play which role (ADR-0005, ADR-0006).

The catalog (SHP-009) and the workspace rules (SHP-033) build a `SemanticModel`; `views.py`
turns it into the `v_orders` / `v_tx` views. Column names are the original column names of the
user tables, exactly as stored.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class AppliedRule:
    """A workspace rule that changes what a table contributes (ADR-0007), shown in F08."""

    id: str
    subject: str
    option_label: str
    affects: tuple[str, ...] = ()
    """View columns whose values the rule changes; empty = every number read from the table."""


@dataclass(frozen=True)
class OrderTable:
    """One row per order: time, status, customer, order total (`specs/domains.md` §2)."""

    table: str
    record_id: str
    event_time: str
    amount: str | None = None
    status: str | None = None
    customer: str | None = None
    channel: str | None = None
    excluded_gaps: tuple[int, ...] = ()
    """`order_amount_gap = exclude` rules: gaps subtracted from the order amount (§4.1)."""
    rules: tuple[AppliedRule, ...] = ()


@dataclass(frozen=True)
class LineTable:
    """Order lines linked to an `OrderTable` by `record_id`."""

    table: str
    record_id: str
    product: str | None = None
    category: str | None = None
    quantity: str | None = None
    unit_price: str | None = None
    amount: str | None = None
    cost: str | None = None
    rules: tuple[AppliedRule, ...] = ()


@dataclass(frozen=True)
class FlatTable:
    """A table with both order and product columns (one row per line, or per order)."""

    table: str
    event_time: str
    record_id: str | None = None
    status: str | None = None
    customer: str | None = None
    channel: str | None = None
    product: str | None = None
    category: str | None = None
    quantity: str | None = None
    unit_price: str | None = None
    amount: str | None = None
    cost: str | None = None
    amount_is_order_total: bool = False
    """§4 "Order-level amounts": `amount` repeats the order total on every line."""
    rules: tuple[AppliedRule, ...] = ()


@dataclass(frozen=True)
class SalesSet:
    id: str
    default_channel: str
    """Source name of the file, used when there is no `channel` column (§4)."""
    orders: OrderTable | None = None
    lines: tuple[LineTable, ...] = ()
    flat: FlatTable | None = None

    def __post_init__(self) -> None:
        if (self.orders is None) == (self.flat is None):
            raise ValueError("a sales set has either an order table or a flat table")
        if self.flat is not None and self.lines:
            raise ValueError("a flat sales set has no line tables")


@dataclass(frozen=True)
class SemanticModel:
    sales_sets: tuple[SalesSet, ...] = field(default_factory=tuple)
    product_aliases_table: str | None = None
    """Table (`alias`, `product`) mapping confirmed product-group members to the group name."""
    table_labels: dict[str, str] = field(default_factory=dict[str, str])
    """Display name per user table (catalog `DataTable.name`); defaults to the table name."""
