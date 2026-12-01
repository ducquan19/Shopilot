import type { components } from "@shopilot/api-types";

type Schemas = components["schemas"];

export type Horizon = Schemas["Horizon"];
export type RecommendationList = Schemas["RecommendationList"];
export type Recommendation = Schemas["Recommendation"];
export type Evidence = Recommendation["evidence"][number];
