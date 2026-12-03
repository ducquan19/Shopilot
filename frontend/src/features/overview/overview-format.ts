import type { ValueFormat } from "@/components/charts/value-format";
import { formatDate, formatMoneyShort, formatMonth } from "@/lib/format";

import type { Kpi, OverviewPeriod, Period, Recommendation } from "./overview.types";

/** Period picker options (F09, DESIGN.md → Screens 2). */
export const PERIOD_OPTIONS: readonly { value: OverviewPeriod; label: string }[] = [
  { value: "last_month", label: "Tháng vừa rồi" },
  { value: "this_quarter", label: "Quý này" },
  { value: "this_year", label: "Năm nay" },
  { value: "all", label: "Toàn bộ" },
];

/** "01/10" from "2026-10-01". */
function dayMonth(date: string): string {
  return formatDate(date).slice(0, 5);
}

/**
 * Caption under the KPI row: "Tháng 10/2026", "Quý 4/2026 (01/10–15/11, chưa trọn quý)",
 * "Năm 2026 (01/01–15/11, chưa trọn năm)", "01/11/2025 – 15/11/2026".
 */
export function periodCaption(key: OverviewPeriod, period: Period): string {
  const [year = "", month = "1"] = period.start.split("-");
  const range = `${dayMonth(period.start)}–${dayMonth(period.end)}`;
  switch (key) {
    case "last_month":
      return `Tháng ${formatMonth(period.start)}`;
    case "this_quarter": {
      const quarter = Math.floor((Number(month) - 1) / 3) + 1;
      return `Quý ${quarter}/${year}${period.partial ? ` (${range}, chưa trọn quý)` : ""}`;
    }
    case "this_year":
      return `Năm ${year}${period.partial ? ` (${range}, chưa trọn năm)` : ""}`;
    case "all":
      return `${formatDate(period.start)} – ${formatDate(period.end)}`;
  }
}

/** Text after the % change on KPI cards; "Toàn bộ" has no preceding period. */
export function changeLabel(key: OverviewPeriod): string | null {
  switch (key) {
    case "last_month":
      return "so với tháng trước";
    case "this_quarter":
      return "so với quý trước";
    case "this_year":
      return "so với năm trước";
    case "all":
      return null;
  }
}

/** Money metrics are shown in VND; counts as numbers. */
export function kpiFormat(metric: Kpi["metric"]): ValueFormat {
  return metric === "revenue" || metric === "aov" || metric === "gross_profit" ? "money" : "number";
}

/** "11/2025 – 10/2026" for the monthly revenue chart. */
export function monthRangeCaption(months: readonly { month: string }[]): string | undefined {
  const first = months[0]?.month;
  const last = months.at(-1)?.month;
  return first && last ? `${formatMonth(first)} – ${formatMonth(last)}` : undefined;
}

/**
 * The months of the monthly-revenue chart that belong to the selected period, as chart labels
 * ("07/2026"), so the chart (always the full data range, F09) can highlight them. None for
 * "Toàn bộ" or when the period has no month in the chart.
 */
export function periodMonths(
  key: OverviewPeriod,
  period: Period,
  months: readonly { month: string }[],
): { from: string; to: string } | null {
  if (key === "all") return null;
  const start = period.start.slice(0, 7);
  const end = period.end.slice(0, 7);
  const inside = months.filter((item) => item.month >= start && item.month <= end);
  const first = inside[0];
  const last = inside.at(-1);
  return first && last ? { from: formatMonth(first.month), to: formatMonth(last.month) } : null;
}

/** "02/2025 – 09/2026 · Vùng tô: 07/2026 – 09/2026" (or one month). */
export function monthlyChartCaption(
  months: readonly { month: string }[],
  highlight: { from: string; to: string } | null,
): string | undefined {
  const range = monthRangeCaption(months);
  if (!range || !highlight) return range;
  const shaded =
    highlight.from === highlight.to ? highlight.from : `${highlight.from} – ${highlight.to}`;
  return `${range} · Vùng tô: ${shaded}`;
}

/** Second line of a highlighted recommendation: "+35 triệu doanh thu dự kiến" or the finding. */
export function recommendationDetail(recommendation: Recommendation): string {
  return recommendation.impactVnd !== null && recommendation.impactVnd > 0
    ? `+${formatMoneyShort(recommendation.impactVnd)} doanh thu dự kiến`
    : recommendation.finding;
}

/** True when the workspace has nothing to show (no committed data). */
export function isOverviewEmpty(overview: {
  kpis: readonly Kpi[];
  monthlyRevenue: readonly unknown[];
  topProducts: readonly unknown[];
}): boolean {
  return (
    overview.kpis.every((kpi) => kpi.value === null) &&
    overview.monthlyRevenue.length === 0 &&
    overview.topProducts.length === 0
  );
}
