import { formatMoney, formatMoneyShort, formatNumber, formatPercent } from "@/lib/format";

/**
 * How a chart or KPI value is formatted. A string (not a function) so server components can
 * pass it to these client components.
 */
export type ValueFormat = "money" | "number" | "percent";

export function formatValue(value: number | null | undefined, format: ValueFormat): string {
  switch (format) {
    case "money":
      return formatMoney(value);
    case "number":
      return formatNumber(value);
    case "percent":
      return formatPercent(value);
  }
}

/** Compact form for chart axes ("182,5 triệu"). */
export function formatAxisValue(value: number, format: ValueFormat): string {
  return format === "money" ? formatMoneyShort(value) : formatValue(value, format);
}

/** Series colors in DESIGN.md order (chart-1 … chart-5). */
export const CHART_COLORS = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
] as const;

export const CHART_SWATCHES = [
  "bg-chart-1",
  "bg-chart-2",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5",
] as const;

export function chartColor(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length] ?? CHART_COLORS[0];
}

export function chartSwatch(index: number): string {
  return CHART_SWATCHES[index % CHART_SWATCHES.length] ?? CHART_SWATCHES[0];
}
