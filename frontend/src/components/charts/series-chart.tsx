"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { cn } from "@/lib/utils";

import { useChartAnimation } from "./chart-animation";

import {
  chartColor,
  chartSwatch,
  formatAxisValue,
  formatValue,
  type ValueFormat,
} from "./value-format";

export type ChartRow = Record<string, string | number | boolean | null>;
export type ChartSeries = { key: string; label: string };

type SeriesChartProps = {
  data: readonly ChartRow[];
  xKey: string;
  series: readonly ChartSeries[];
  format?: ValueFormat;
  /** Accessible description of the chart. */
  label: string;
  /** Tailwind height class; charts keep a fixed height (DESIGN.md → Layout). */
  heightClass?: string;
  /** Tooltip label prefix, e.g. "Tháng". */
  labelPrefix?: string;
  className?: string;
};

/** x labels (inclusive) to highlight, e.g. the months of the selected period. */
export type ChartHighlight = { from: string; to: string };

const AXIS_TICK = { className: "fill-on-surface-muted text-label-md" };

type TooltipPayload = readonly { value?: unknown; name?: unknown; dataKey?: unknown }[];

function SeriesTooltip({
  active,
  payload,
  label,
  series,
  format,
  labelPrefix,
}: {
  active?: boolean;
  payload?: TooltipPayload;
  label?: unknown;
  series: readonly ChartSeries[];
  format: ValueFormat;
  labelPrefix?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const title = typeof label === "string" || typeof label === "number" ? String(label) : "";
  return (
    <div className="flex flex-col gap-xs rounded-md border border-outline bg-surface px-3 py-sm text-label-md text-on-surface tabular-nums shadow-overlay">
      {title ? (
        <span className="text-on-surface-muted">
          {labelPrefix ? `${labelPrefix} ` : ""}
          {title}
        </span>
      ) : null}
      {payload.map((entry) => {
        const index = series.findIndex((item) => item.key === entry.dataKey);
        const value = typeof entry.value === "number" ? entry.value : null;
        return (
          <span key={String(entry.dataKey)} className="flex items-center gap-sm">
            <span
              className={cn("inline-block size-2 rounded-full", chartSwatch(Math.max(index, 0)))}
              aria-hidden="true"
            />
            {series.length > 1 ? `${series[index]?.label ?? ""}: ` : ""}
            {formatValue(value, format)}
          </span>
        );
      })}
    </div>
  );
}

function Legend({ series }: { series: readonly ChartSeries[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="flex flex-wrap gap-md">
      {series.map((item, index) => (
        <li key={item.key} className="flex items-center gap-xs text-label-md text-on-surface-muted">
          <span className={cn("size-2 rounded-full", chartSwatch(index))} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** Line chart for time series; one line per series in chart-1…chart-5 order. */
export function LineSeriesChart({
  data,
  xKey,
  series,
  format = "money",
  label,
  heightClass = "h-60",
  labelPrefix,
  className,
  highlight,
}: SeriesChartProps & { highlight?: ChartHighlight | null }) {
  const animation = useChartAnimation();
  const labels = data.map((row) => String(row[xKey]));
  const fromIndex = highlight ? labels.indexOf(highlight.from) : -1;
  const toIndex = highlight ? labels.indexOf(highlight.to) : -1;
  const highlighted = (index: number) => fromIndex >= 0 && index >= fromIndex && index <= toIndex;
  return (
    <div className={cn("flex flex-col gap-sm", className)}>
      <div className={cn("w-full", heightClass)} role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={[...data]} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
            {highlight && fromIndex >= 0 && toIndex > fromIndex ? (
              <ReferenceArea
                x1={highlight.from}
                x2={highlight.to}
                fill="var(--color-primary)"
                fillOpacity={0.1}
                stroke="none"
                ifOverflow="visible"
              />
            ) : null}
            <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="var(--color-outline)" />
            <XAxis
              dataKey={xKey}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              // Every label up to 12 points (a year of months); thinned out beyond that.
              interval={data.length <= 12 ? 0 : "preserveStartEnd"}
              tickMargin={8}
            />
            <YAxis
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={84}
              tickFormatter={(value: number) => formatAxisValue(value, format)}
            />
            <Tooltip
              cursor={{ stroke: "var(--color-outline-strong)" }}
              content={(props) => (
                <SeriesTooltip
                  active={props.active}
                  payload={props.payload}
                  label={props.label}
                  series={series}
                  format={format}
                  labelPrefix={labelPrefix}
                />
              )}
            />
            {series.map((item, index) => {
              const color = chartColor(index);
              return (
                <Line
                  key={item.key}
                  type="linear"
                  dataKey={item.key}
                  name={item.label}
                  stroke={color}
                  strokeWidth={2.5}
                  // Months of the selected period are filled (a one-month period has no band).
                  dot={(props: { cx?: number; cy?: number; index?: number }) => {
                    const on = highlighted(props.index ?? -1);
                    return (
                      <circle
                        key={`dot-${props.index ?? 0}`}
                        cx={props.cx}
                        cy={props.cy}
                        r={on ? 4.5 : 3.5}
                        fill={on ? color : "var(--color-surface)"}
                        stroke={color}
                        strokeWidth={2}
                      />
                    );
                  }}
                  activeDot={{ r: 5, fill: color, stroke: "var(--color-surface)", strokeWidth: 2 }}
                  {...animation}
                />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Legend series={series} />
    </div>
  );
}

type BarSeriesChartProps = SeriesChartProps & {
  /** Single series only: bar drawn in chart-1, others in chart-5. Default: all chart-1. */
  highlightIndex?: number;
};

/** Bar chart for comparing ≤ 12 groups (F07). */
export function BarSeriesChart({
  data,
  xKey,
  series,
  format = "money",
  label,
  heightClass = "h-60",
  labelPrefix,
  highlightIndex,
  className,
}: BarSeriesChartProps) {
  const animation = useChartAnimation();
  const single = series.length === 1;
  return (
    <div className={cn("flex flex-col gap-sm", className)}>
      <div className={cn("w-full", heightClass)} role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={[...data]} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="var(--color-outline)" />
            <XAxis
              dataKey={xKey}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
            />
            <YAxis
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={84}
              tickFormatter={(value: number) => formatAxisValue(value, format)}
            />
            <Tooltip
              cursor={{ fill: "var(--color-surface-muted)" }}
              content={(props) => (
                <SeriesTooltip
                  active={props.active}
                  payload={props.payload}
                  label={props.label}
                  series={series}
                  format={format}
                  labelPrefix={labelPrefix}
                />
              )}
            />
            {series.map((item, seriesIndex) => (
              <Bar
                key={item.key}
                dataKey={item.key}
                name={item.label}
                fill={chartColor(seriesIndex)}
                radius={[6, 6, 0, 0]}
                maxBarSize={56}
                {...animation}
              >
                {single
                  ? data.map((row, index) => (
                      <Cell
                        key={`${String(row[xKey])}-${index}`}
                        fill={
                          highlightIndex === undefined || highlightIndex === index
                            ? chartColor(0)
                            : chartColor(4)
                        }
                      />
                    ))
                  : null}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend series={series} />
    </div>
  );
}
