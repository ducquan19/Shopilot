import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

import { DATA_ENDS_AT, TOP_RECOMMENDATIONS } from "./sample-data";
import { currentSession } from "./session";

type Schemas = components["schemas"];
type Horizon = Schemas["Horizon"];
type Recommendation = Schemas["Recommendation"];
type RecommendationList = Schemas["RecommendationList"];

/** DESIGN.md → Screens 4, card 4: a low-confidence early signal without an impact. */
const CHANNEL_SHIFT: Recommendation = {
  id: "rec-4",
  horizon: "month",
  area: "channel",
  signal: "channel_shift",
  title: "TikTok Shop đang tăng tỷ trọng",
  finding:
    "Tín hiệu sớm, chưa đủ để kết luận — tỷ trọng doanh thu từ TikTok Shop tăng từ 24% lên 31% trong 60 ngày gần nhất.",
  evidence: [
    {
      label: "08/2026",
      value: 24,
      format: "percent",
      question: "Tỷ trọng doanh thu theo kênh tháng 8/2026?",
    },
    {
      label: "10/2026",
      value: 31,
      format: "percent",
      question: "Doanh thu theo kênh tháng 10?",
    },
  ],
  action: "Theo dõi thêm 30 ngày và giữ ổn định lịch livestream hiện tại trên TikTok Shop.",
  impactVnd: null,
  assumptions: [],
  confidence: "low",
  feedback: null,
};

const YEAR_ITEMS: Recommendation[] = [
  {
    id: "rec-y1",
    horizon: "year",
    area: "restock",
    signal: "seasonal_peak",
    title: "Chuẩn bị hàng cho mùa cao điểm tháng 1",
    finding: "Tháng 1/2026 doanh thu đạt 175.400.000đ, cao hơn 31% so với trung bình tháng.",
    evidence: [
      {
        label: "01/2026",
        value: 175_400_000,
        format: "money",
        question: "Doanh thu tháng 1/2026 là bao nhiêu?",
      },
    ],
    action: "Lên kế hoạch nhập hàng Tết từ đầu tháng 12/2026.",
    impactVnd: 28_000_000,
    assumptions: ["Nhu cầu tháng 1/2027 tương tự tháng 1/2026."],
    confidence: "medium",
    feedback: null,
  },
];

function listFor(horizon: Horizon): RecommendationList {
  if (currentSession()?.workspace.isEmpty) {
    if (horizon === "year") {
      return {
        horizon,
        dataEndsAt: null,
        available: false,
        unavailableReason: "Chưa có dữ liệu để phân tích xu hướng theo năm.",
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
  switch (horizon) {
    case "day":
      return {
        horizon,
        dataEndsAt: DATA_ENDS_AT,
        available: true,
        unavailableReason: null,
        emptyReason:
          "Các chỉ số doanh thu và đơn hàng hôm nay đang ổn định so với mức trung bình gần đây.",
        items: [],
      };
    case "month":
      return {
        horizon,
        dataEndsAt: DATA_ENDS_AT,
        available: true,
        unavailableReason: null,
        emptyReason: null,
        items: [...TOP_RECOMMENDATIONS, CHANNEL_SHIFT],
      };
    case "year":
      return {
        horizon,
        dataEndsAt: DATA_ENDS_AT,
        available: true,
        unavailableReason: null,
        emptyReason: null,
        items: YEAR_ITEMS,
      };
  }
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
