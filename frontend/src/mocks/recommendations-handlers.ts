import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

import { SAMPLE_RECOMMENDATIONS } from "./sample-recommendations";
import { currentSession } from "./session";

type Schemas = components["schemas"];
type Horizon = Schemas["Horizon"];
type RecommendationList = Schemas["RecommendationList"];

function listFor(horizon: Horizon): RecommendationList {
  if (currentSession()?.workspace.isEmpty) {
    if (horizon === "year") {
      return {
        horizon,
        dataEndsAt: null,
        available: false,
        unavailableReason: "Cần ít nhất 12 tháng dữ liệu để so sánh với cùng kỳ năm ngoái.",
        emptyReason: null,
        items: [],
      };
    }
    return {
      horizon,
      dataEndsAt: null,
      available: true,
      unavailableReason: null,
      emptyReason: "Chưa có dữ liệu. Tải file bán hàng để nhận đề xuất.",
      items: [],
    };
  }
  return SAMPLE_RECOMMENDATIONS[horizon];
}

const HORIZONS: readonly Horizon[] = ["day", "month", "year"];

/** GET /api/v1/recommendations (F10). */
export const recommendationsHandlers = [
  http.get("*/api/v1/recommendations", ({ request }) => {
    const value = new URL(request.url).searchParams.get("horizon");
    const horizon = HORIZONS.find((item) => item === value) ?? "month";
    return HttpResponse.json(listFor(horizon));
  }),
];
