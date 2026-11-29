import type { components } from "@shopilot/api-types";

type Schemas = components["schemas"];

export type Overview = Schemas["Overview"];
export type Kpi = Schemas["Kpi"];
export type Period = Schemas["Period"];
export type Recommendation = Schemas["Recommendation"];

/** `period` query values of GET /api/v1/overview. */
export type OverviewPeriod = "last_month" | "this_quarter" | "this_year" | "all";
