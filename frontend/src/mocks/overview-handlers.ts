import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

import {
  DATA_ENDS_AT,
  MONTHLY_REVENUE,
  PERIODS,
  type KpiValues,
  type PeriodKey,
  sharePct,
} from "./sample-data";
import { topRecommendations } from "./recommendations-handlers";
import { currentSession } from "./session";

type Schemas = components["schemas"];
type Overview = Schemas["Overview"];
type Kpi = Schemas["Kpi"];

const KPI_FIELDS: [Kpi["metric"], string, keyof KpiValues][] = [
  ["revenue", "Doanh thu", "revenue"],
  ["order_count", "Số đơn", "orders"],
  ["aov", "Giá trị đơn trung bình", "aov"],
  ["units_sold", "Số lượng bán", "units"],
];

function kpis(current: KpiValues, previous: KpiValues | null): Kpi[] {
  return KPI_FIELDS.map(([metric, label, field]) => {
    const value = current[field];
    const previousValue = previous ? previous[field] : null;
    return {
      metric,
      label,
      value,
      previousValue,
      changePct: previousValue
        ? Math.round(((value - previousValue) / previousValue) * 1000) / 10
        : null,
    };
  });
}

export function overviewFor(key: PeriodKey): Overview {
  const data = PERIODS[key];
  const total = data.channels.reduce((sum, [, revenue]) => sum + revenue, 0);
  return {
    period: data.period,
    anchor: { date: DATA_ENDS_AT, rule: "latest_data", dataEndsAt: DATA_ENDS_AT },
    kpis: kpis(data.kpis, data.previous),
    monthlyRevenue: MONTHLY_REVENUE,
    topProducts: data.topProducts.map(([name, revenue]) => ({ name, revenue })),
    channelShare: data.channels.map(([channel, revenue]) => ({
      channel,
      revenue,
      sharePct: sharePct(revenue, total),
    })),
    topRecommendations: topRecommendations(),
  };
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

const PERIOD_KEYS: readonly PeriodKey[] = ["last_month", "this_quarter", "this_year", "all"];

/** GET /api/v1/overview (F09). */
export const overviewHandlers = [
  http.get("*/api/v1/overview", ({ request }) => {
    const value = new URL(request.url).searchParams.get("period") ?? "last_month";
    const period = PERIOD_KEYS.find((item) => item === value) ?? "last_month";
    if (currentSession()?.workspace.isEmpty) return HttpResponse.json(emptyOverview());
    return HttpResponse.json(overviewFor(period));
  }),
];
