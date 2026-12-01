"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import { formatMoneyShort, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

import { useChartAnimation } from "./chart-animation";
import { ChartCard, type ChartCardStateProps } from "./chart-card";
import { chartColor, chartSwatch, formatValue, type ValueFormat } from "./value-format";

/** `sharePct` from the API is shown as is, so it matches the server (F09); otherwise computed. */
export type DonutSlice = { label: string; value: number; sharePct?: number };

type DonutChartCardProps = ChartCardStateProps & {
  title: string;
  caption?: string;
  data: readonly DonutSlice[];
  format?: ValueFormat;
  /** Label above the total in the middle of the donut. */
  centerLabel?: string;
  className?: string;
};

/** Donut with total in the middle and a legend with shares, e.g. "Doanh thu theo kênh". */
export function DonutChartCard({
  title,
  caption,
  data,
  format = "money",
  centerLabel = "Tổng",
  className,
  ...state
}: DonutChartCardProps) {
  const animation = useChartAnimation();
  const total = data.reduce((sum, slice) => sum + slice.value, 0);
  const share = (slice: DonutSlice) =>
    slice.sharePct ?? (total > 0 ? Math.round((slice.value / total) * 100) : 0);

  return (
    <ChartCard title={title} caption={caption} className={className} {...state}>
      <div className="relative mx-auto h-44 w-44" role="img" aria-label={title}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={[...data]}
              dataKey="value"
              nameKey="label"
              innerRadius="70%"
              outerRadius="100%"
              paddingAngle={1}
              stroke="var(--color-surface)"
              startAngle={90}
              endAngle={-270}
              {...animation}
            >
              {data.map((slice, index) => (
                <Cell key={slice.label} fill={chartColor(index)} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const entry = payload?.[0];
                if (!active || !entry || typeof entry.value !== "number") return null;
                return (
                  <div className="rounded-md border border-outline bg-surface px-3 py-xs text-label-md text-on-surface tabular-nums shadow-overlay">
                    {String(entry.name ?? "")}: {formatValue(entry.value, format)}
                  </div>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-label-md text-on-surface-muted">{centerLabel}</span>
          <span className="text-title-md tabular-nums">
            {format === "money" ? formatMoneyShort(total) : formatValue(total, format)}
          </span>
        </div>
      </div>
      <ul className="flex flex-col gap-sm">
        {data.map((slice, index) => (
          <li key={slice.label} className="flex items-center justify-between gap-sm">
            <span className="flex items-center gap-sm text-body-md">
              <span
                className={cn("size-2 shrink-0 rounded-full", chartSwatch(index))}
                aria-hidden="true"
              />
              {slice.label}
            </span>
            <span className="flex items-center gap-sm tabular-nums">
              <span className="text-label-md text-on-surface-muted">
                {formatValue(slice.value, format)}
              </span>
              <span className="w-10 text-right text-title-md">{formatPercent(share(slice))}</span>
            </span>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}
