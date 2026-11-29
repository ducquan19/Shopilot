import { BarSeriesChart, type ChartRow, LineSeriesChart } from "@/components/charts/series-chart";

import { chartFormat, formatCell } from "../answer-format";
import type { Visual } from "../chat.types";
import { RowSetTable } from "@/components/ui/row-set-table";

/** Chart or table under an answer: line for time series, bar for ≤ 12 groups, otherwise a table (F07). */
export function AnswerVisual({ visual, label }: { visual: Visual; label: string }) {
  const { columns, rows } = visual.data;
  const xColumn = columns.find((column) => column.key === visual.xKey);
  const yColumns = columns.filter((column) => visual.yKeys?.includes(column.key));

  if (visual.type === "table" || !xColumn || yColumns.length === 0) {
    return (
      <div className="flex flex-col gap-xs">
        <RowSetTable rowSet={visual.data} caption={label} />
        {visual.truncated ? (
          <p className="text-label-md text-on-surface-muted">Chỉ hiển thị 1.000 dòng đầu</p>
        ) : null}
      </div>
    );
  }

  // x labels in Vietnamese formats ("10/2026", "15/11/2026"); y values stay numeric for the chart.
  const data: ChartRow[] = rows.map((row) => ({
    ...row,
    [xColumn.key]: formatCell(row[xColumn.key], xColumn.format),
  }));
  const series = yColumns.map((column) => ({ key: column.key, label: column.label }));
  const format = chartFormat(yColumns[0]?.format);
  const Chart = visual.type === "line" ? LineSeriesChart : BarSeriesChart;

  return (
    <div className="rounded-md border border-outline bg-background p-md">
      <Chart
        data={data}
        xKey={xColumn.key}
        series={series}
        format={format}
        label={label}
        heightClass="h-56"
      />
    </div>
  );
}
