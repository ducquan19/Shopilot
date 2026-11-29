"use client";

import { ChartCard, type ChartCardStateProps } from "./chart-card";
import { LineSeriesChart } from "./series-chart";
import type { ValueFormat } from "./value-format";

export type LinePoint = { label: string; value: number };

type LineChartCardProps = ChartCardStateProps & {
  title: string;
  caption?: string;
  data: readonly LinePoint[];
  format?: ValueFormat;
  /** Tooltip label prefix, e.g. "Tháng". */
  labelPrefix?: string;
  className?: string;
};

const SERIES = [{ key: "value", label: "" }];

/** Single-series line chart card (uses only chart-1), e.g. "Doanh thu theo tháng". */
export function LineChartCard({
  title,
  caption,
  data,
  format = "money",
  labelPrefix,
  className,
  ...state
}: LineChartCardProps) {
  return (
    <ChartCard title={title} caption={caption} className={className} {...state}>
      <LineSeriesChart
        data={data}
        xKey="label"
        series={SERIES}
        format={format}
        label={title}
        labelPrefix={labelPrefix}
      />
    </ChartCard>
  );
}
