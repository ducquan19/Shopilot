import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

import { DATA_ENDS_AT, TOP_RECOMMENDATIONS } from "./sample-data";
import { currentSession } from "./session";

type Schemas = components["schemas"];
type Horizon = Schemas["Horizon"];
type Recommendation = Schemas["Recommendation"];
type RecommendationList = Schemas["RecommendationList"];

/** DESIGN.md → Screens 4, card 4: a low-confidence early signal without an impact. */
const SLOW_MOVER: Recommendation = {
  id: "rec-4",
  horizon: "month",
  area: "product",
  signal: "slow_mover",
  title: "Bánh mì que pate không bán được 45 ngày",
  finding:
    "Tín hiệu sớm, chưa đủ để kết luận — Bánh mì que pate không có đơn nào từ 01/08/2026 đến 14/09/2026.",
  evidence: [
    {
      label: "Số ngày không bán",
      value: 45,
      format: "number",
      question: "Bánh mì que pate bán lần cuối ngày nào?",
    },
  ],
  action: "Kiểm tra món này còn trên menu không; nếu còn, thử bán kèm combo với cà phê.",
  impactVnd: null,
  assumptions: [],
  confidence: "low",
  feedback: null,
};

const YEAR_ITEMS: Recommendation[] = [
  {
    id: "rec-y1",
    horizon: "year",
    area: "product",
    signal: "high_returns",
    title: "Xem lại công thức Cà phê muối (M)",
    finding: "Tỷ lệ trả lại của Cà phê muối (M) là 1,06%, trong khi trung bình các món là 0,4%.",
    evidence: [
      {
        label: "Cà phê muối (M)",
        value: 1.06,
        format: "percent",
        question: "Tỷ lệ trả hàng của Cà phê muối (M) là bao nhiêu?",
      },
      {
        label: "Trung bình",
        value: 0.4,
        format: "percent",
        question: "Tỷ lệ trả hàng trung bình là bao nhiêu?",
      },
    ],
    action: "Hỏi lại khách và nhân viên pha chế về vị của món, chuẩn hóa lượng muối mỗi ly.",
    impactVnd: null,
    assumptions: [],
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
        items: [...TOP_RECOMMENDATIONS, SLOW_MOVER],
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
