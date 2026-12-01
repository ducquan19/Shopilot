import { cn } from "@/lib/utils";

import { ChartCard, type ChartCardStateProps } from "./chart-card";
import { formatValue, type ValueFormat } from "./value-format";

export type BarListItem = { label: string; value: number };

type BarListProps = {
  data: readonly BarListItem[];
  format?: ValueFormat;
  /** Row drawn in teal; the others are neutral. Default: the first (largest) row. */
  highlightIndex?: number;
  className?: string;
};

/** Horizontal ranked bars with values (Tremor BarList pattern), e.g. "Top 10 sản phẩm". */
export function BarList({ data, format = "money", highlightIndex = 0, className }: BarListProps) {
  const max = Math.max(0, ...data.map((item) => item.value));
  return (
    <ol className={cn("flex flex-col gap-sm", className)}>
      {data.map((item, index) => {
        const share = max > 0 ? Math.max(0.02, item.value / max) : 0;
        return (
          <li key={item.label} className="flex items-center gap-md">
            <div className="relative min-h-8 min-w-0 flex-1">
              <div
                className={cn(
                  "bar-fill absolute inset-0 rounded-sm",
                  index === highlightIndex ? "bg-primary-container" : "bg-surface-muted",
                )}
                style={{ ["--bar" as string]: share }}
                aria-hidden="true"
              />
              {/* Long Vietnamese names wrap instead of being truncated (DESIGN.md → Layout). */}
              <span className="relative flex min-h-8 items-center px-sm py-xs text-body-md text-pretty text-on-surface">
                {item.label}
              </span>
            </div>
            <span className="shrink-0 text-right text-title-md whitespace-nowrap tabular-nums">
              {formatValue(item.value, format)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

type BarListCardProps = ChartCardStateProps &
  BarListProps & {
    title: string;
    caption?: string;
  };

export function BarListCard({
  title,
  caption,
  data,
  format,
  className,
  ...state
}: BarListCardProps) {
  return (
    <ChartCard title={title} caption={caption} className={className} {...state}>
      <BarList data={data} format={format} />
    </ChartCard>
  );
}
