"""The JSON query plan the LLM returns (ADR-0005 decision 2). Code does everything else.

The models are written for OpenAI Structured Outputs (strict): every field is required, optional
values are nullable. Limits are enforced by `validate_plan`, not by the schema.
"""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict

from shopilot.qa.time import TimeExpr, TimeExprKind
from shopilot.semantic.metrics import Dimension, MetricCode

Intent = Literal["metric_query", "custom_sql", "not_found", "out_of_scope"]
FilterDimension = Literal["channel", "product", "category", "customer"]
SortDirection = Literal["asc", "desc"]

MAX_METRICS = 3
MAX_GROUP_BY = 2
MAX_LIMIT = 50


class PlanModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class PlanTime(PlanModel):
    kind: TimeExprKind
    label: str
    month: int | None
    quarter: int | None
    year: int | None
    n: int | None
    day: date | None
    start: date | None
    end: date | None

    def to_expr(self) -> TimeExpr:
        return TimeExpr(
            kind=self.kind,
            label=self.label,
            month=self.month,
            quarter=self.quarter,
            year=self.year,
            n=self.n,
            day=self.day,
            start=self.start,
            end=self.end,
        )


class PlanFilter(PlanModel):
    dimension: FilterDimension
    values: list[str]


class PlanSort(PlanModel):
    by: Literal["value", "month", "day", "weekday", "channel", "product", "category", "customer"]
    direction: SortDirection


class QueryPlan(PlanModel):
    intent: Intent
    metrics: list[MetricCode]
    time: PlanTime | None
    compare_time: PlanTime | None
    group_by: list[Dimension]
    filters: list[PlanFilter]
    sort: PlanSort | None
    limit: int | None
    forecast: bool
    custom_sql: str | None


class InvalidPlanError(ValueError):
    pass


def validate_plan(plan: QueryPlan) -> QueryPlan:
    """Reject plans that the compiler cannot honour (limits of the plan contract)."""
    if plan.intent in ("not_found", "out_of_scope"):
        return plan
    if plan.intent == "custom_sql":
        if not plan.custom_sql:
            raise InvalidPlanError("custom_sql intent without SQL")
        return plan
    if not 1 <= len(plan.metrics) <= MAX_METRICS or len(set(plan.metrics)) != len(plan.metrics):
        raise InvalidPlanError("1 to 3 distinct metrics")
    if len(plan.group_by) > MAX_GROUP_BY or len(set(plan.group_by)) != len(plan.group_by):
        raise InvalidPlanError("at most 2 distinct group_by dimensions")
    if plan.limit is not None and not 1 <= plan.limit <= MAX_LIMIT:
        raise InvalidPlanError("limit out of range")
    if plan.compare_time is not None and plan.time is None:
        raise InvalidPlanError("compare_time needs time")
    if plan.forecast and plan.metrics != ["revenue"]:
        raise InvalidPlanError("forecasts are for revenue only")
    if plan.sort is not None and plan.sort.by != "value" and plan.sort.by not in plan.group_by:
        raise InvalidPlanError("sort by a dimension that is not grouped")
    return plan
