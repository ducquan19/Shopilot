import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

import { SAMPLE_RECOMMENDATIONS } from "./sample-recommendations";
import { currentSession } from "./session";

type Schemas = components["schemas"];
type Horizon = Schemas["Horizon"];
type RecommendationList = Schemas["RecommendationList"];

type FeedbackValue = NonNullable<Schemas["Recommendation"]["feedback"]>;

/** Feedback per recommendation id, kept until the page reloads. */
const feedback = new Map<string, FeedbackValue>();

export function resetRecommendationMocks(): void {
  feedback.clear();
}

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
  const list = SAMPLE_RECOMMENDATIONS[horizon];
  // F12: "Không phù hợp" hides a card (the sample's signals never change); "Hữu ích" marks it.
  const items = list.items
    .filter((item) => feedback.get(item.id) !== "not_relevant")
    .map((item) => ({ ...item, feedback: feedback.get(item.id) ?? null }));
  return {
    ...list,
    items,
    emptyReason:
      items.length === 0 && list.items.length > 0
        ? "Bạn đã đánh dấu Không phù hợp cho tất cả đề xuất hiện có."
        : list.emptyReason,
  };
}

/** The overview's highlights: the first 3 shown recommendations of "Tháng này" (F09). */
export function topRecommendations(): Schemas["Recommendation"][] {
  return listFor("month").items.slice(0, 3);
}

const HORIZONS: readonly Horizon[] = ["day", "month", "year"];

/** GET /api/v1/recommendations (F10). */
export const recommendationsHandlers = [
  http.get("*/api/v1/recommendations", ({ request }) => {
    const value = new URL(request.url).searchParams.get("horizon");
    const horizon = HORIZONS.find((item) => item === value) ?? "month";
    return HttpResponse.json(listFor(horizon));
  }),

  http.put("*/api/v1/recommendations/:recommendationId/feedback", async ({ params, request }) => {
    const id = String(params.recommendationId);
    const known = Object.values(SAMPLE_RECOMMENDATIONS).some((list) =>
      list.items.some((item) => item.id === id),
    );
    if (!known) {
      return HttpResponse.json<Schemas["Error"]>(
        { code: "NOT_FOUND", message: "Không tìm thấy đề xuất này" },
        { status: 404 },
      );
    }
    const body = (await request.json()) as { value?: unknown };
    if (body.value !== "useful" && body.value !== "not_relevant") {
      return HttpResponse.json<Schemas["Error"]>(
        { code: "VALIDATION_ERROR", message: "Phản hồi không hợp lệ." },
        { status: 400 },
      );
    }
    feedback.set(id, body.value);
    return new HttpResponse(null, { status: 204 });
  }),
];
