"use client";

import { ChartCard, type ChartCardStateProps } from "./chart-card";
import { BarSeriesChart } from "./series-chart";
import type { ValueFormat } from "./value-format";

export type BarPoint = { label: string; value: number };

type BarChartCardProps = ChartCardStateProps & {
  title: string;
  caption?: string;
  data: readonly BarPoint[];
  format?: ValueFormat;
  labelPrefix?: string;
  /** Index of a bar to emphasize with chart-1; the others use chart-5. Default: all chart-1. */
  highlightIndex?: number;
  className?: string;
};

const SERIES = [{ key: "value", label: "" }];

/** Vertical bar chart card, e.g. revenue by weekday or a two-period comparison. */
export function BarChartCard({
  title,
  caption,
  data,
  format = "money",
  labelPrefix,
  highlightIndex,
  className,
  ...state
}: BarChartCardProps) {
  return (
    <ChartCard title={title} caption={caption} className={className} {...state}>
      <BarSeriesChart
        data={data}
        xKey="label"
        series={SERIES}
        format={format}
        label={title}
        labelPrefix={labelPrefix}
        highlightIndex={highlightIndex}
      />
    </ChartCard>
  );
}
