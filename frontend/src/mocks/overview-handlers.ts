import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

import {
  CHANNEL_SHARE,
  DATA_ENDS_AT,
  MONTHLY_REVENUE,
  NOVEMBER_TO_DATE,
  TOP_PRODUCTS_OCTOBER,
  TOP_RECOMMENDATIONS,
} from "./sample-data";
import { currentSession } from "./session";

type Schemas = components["schemas"];
type Overview = Schemas["Overview"];
type Kpi = Schemas["Kpi"];

type PeriodKey = "last_month" | "this_quarter" | "this_year" | "all";

function sumRevenue(from: string, to: string): number {
  return MONTHLY_REVENUE.filter((item) => item.month >= from && item.month <= to).reduce(
    (total, item) => total + item.revenue,
    0,
  );
}

function kpis(
  revenue: number,
  previousRevenue: number | null,
  orders: number,
  previousOrders: number | null,
  units: number,
  previousUnits: number | null,
): Kpi[] {
  const change = (value: number, previous: number | null) =>
    previous ? Math.round(((value - previous) / previous) * 1000) / 10 : null;
  const aov = Math.round(revenue / orders);
  const previousAov =
    previousRevenue && previousOrders ? Math.round(previousRevenue / previousOrders) : null;
  return [
    {
      metric: "revenue",
      label: "Doanh thu",
      value: revenue,
      previousValue: previousRevenue,
      changePct: change(revenue, previousRevenue),
    },
    {
      metric: "order_count",
      label: "Số đơn",
      value: orders,
      previousValue: previousOrders,
      changePct: change(orders, previousOrders),
    },
    {
      metric: "aov",
      label: "Giá trị đơn trung bình",
      value: aov,
      previousValue: previousAov,
      changePct: change(aov, previousAov),
    },
    {
      metric: "units_sold",
      label: "Số lượng bán",
      value: units,
      previousValue: previousUnits,
      changePct: change(units, previousUnits),
    },
  ];
}

/** DESIGN.md → Screens 2: 182.450.000đ +12,3%; 1.186 +8,1%; 153.800đ +3,9%; 2.457 −2,4%. */
const LAST_MONTH_KPIS: Kpi[] = [
  {
    metric: "revenue",
    label: "Doanh thu",
    value: 182_450_000,
    previousValue: 162_430_000,
    changePct: 12.3,
  },
  { metric: "order_count", label: "Số đơn", value: 1186, previousValue: 1097, changePct: 8.1 },
  {
    metric: "aov",
    label: "Giá trị đơn trung bình",
    value: 153_800,
    previousValue: 148_000,
    changePct: 3.9,
  },
  {
    metric: "units_sold",
    label: "Số lượng bán",
    value: 2457,
    previousValue: 2517,
    changePct: -2.4,
  },
];

function channelShare(revenue: number) {
  return CHANNEL_SHARE.map((item) => ({
    ...item,
    revenue: Math.round((revenue * item.sharePct) / 100),
  }));
}

function scaleProducts(factor: number) {
  return TOP_PRODUCTS_OCTOBER.map((item) => ({
    ...item,
    revenue: Math.round((item.revenue * factor) / 50_000) * 50_000,
  }));
}

export function overviewFor(period: PeriodKey): Overview {
  const anchor = { date: DATA_ENDS_AT, rule: "latest_data" as const, dataEndsAt: DATA_ENDS_AT };
  const base = { anchor, monthlyRevenue: MONTHLY_REVENUE, topRecommendations: TOP_RECOMMENDATIONS };
  switch (period) {
    case "last_month":
      return {
        ...base,
        period: { label: "tháng vừa rồi", start: "2026-10-01", end: "2026-10-31", partial: false },
        kpis: LAST_MONTH_KPIS,
        topProducts: TOP_PRODUCTS_OCTOBER,
        channelShare: channelShare(182_450_000),
      };
    case "this_quarter": {
      const revenue = 182_450_000 + NOVEMBER_TO_DATE;
      return {
        ...base,
        period: { label: "quý này", start: "2026-10-01", end: "2026-11-15", partial: true },
        // Previous = same-length preceding period 01/07–15/08 (contracts → Kpi.previousValue).
        kpis: kpis(revenue, 228_600_000, 1747, 1540, 3612, 3480),
        topProducts: scaleProducts(1.47),
        channelShare: channelShare(revenue),
      };
    }
    case "this_year": {
      const revenue = sumRevenue("2026-01", "2026-10") + NOVEMBER_TO_DATE;
      return {
        ...base,
        period: { label: "năm nay", start: "2026-01-01", end: "2026-11-15", partial: true },
        kpis: kpis(revenue, null, 10_412, null, 21_380, null),
        topProducts: scaleProducts(8.6),
        channelShare: channelShare(revenue),
      };
    }
    case "all": {
      const revenue = sumRevenue("2025-11", "2026-10") + NOVEMBER_TO_DATE;
      return {
        ...base,
        period: { label: "toàn bộ", start: "2025-11-01", end: DATA_ENDS_AT, partial: false },
        kpis: kpis(revenue, null, 12_005, null, 24_690, null).map((kpi) => ({
          ...kpi,
          changePct: null,
        })),
        topProducts: scaleProducts(10.1),
        channelShare: channelShare(revenue),
      };
    }
  }
}

/** A workspace without data (new owner, or after "Xóa workspace"). */
function emptyOverview(): Overview {
  const base = overviewFor("last_month");
  return {
    ...base,
    anchor: { date: DATA_ENDS_AT, rule: "today", dataEndsAt: null },
    kpis: base.kpis.map((kpi) => ({ ...kpi, value: null, previousValue: null, changePct: null })),
    monthlyRevenue: [],
    topProducts: [],
    channelShare: [],
    topRecommendations: [],
  };
}

const PERIODS: readonly PeriodKey[] = ["last_month", "this_quarter", "this_year", "all"];

/** GET /api/v1/overview (F09). */
export const overviewHandlers = [
  http.get("*/api/v1/overview", ({ request }) => {
    const value = new URL(request.url).searchParams.get("period") ?? "last_month";
    const period = PERIODS.find((item) => item === value) ?? "last_month";
    if (currentSession()?.workspace.isEmpty) return HttpResponse.json(emptyOverview());
    return HttpResponse.json(overviewFor(period));
  }),
];
