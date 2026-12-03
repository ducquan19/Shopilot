import { TrendingDownIcon, TrendingUpIcon } from "lucide-react";

import { AnimatedNumber } from "@/components/motion/animated-number";
import { ErrorState } from "@/components/ui/error-state";
import { SkeletonKpiCard } from "@/components/ui/skeleton";
import { formatPercentChange } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { DataStatus } from "./chart-card";
import type { ValueFormat } from "./value-format";

type KpiCardProps = {
  label: string;
  /** null → missing-data state ("Chưa có dữ liệu"). */
  value: number | null;
  format?: ValueFormat;
  /** Change in percent (12.3 = +12,3%); null hides the change line. */
  change?: number | null;
  changeLabel?: string;
  /** Helper line for the missing-data state. */
  missingHelper?: string;
  status?: Exclude<DataStatus, "empty">;
  onRetry?: () => void;
  className?: string;
};

/** DESIGN.md → kpi-card: label → value (display-number) → change line. */
export function KpiCard({
  label,
  value,
  format = "number",
  change = null,
  changeLabel = "so với tháng trước",
  missingHelper = "Tải thêm dữ liệu để xem chỉ số này",
  status = "ready",
  onRetry,
  className,
}: KpiCardProps) {
  if (status === "loading") return <SkeletonKpiCard className={className} />;

  const cardClass = cn(
    // A container, so the value can step down when the card is narrow (2 per row on mobile).
    "@container flex h-full flex-col justify-between gap-sm rounded-lg border border-outline bg-surface p-md shadow-card sm:p-5",
    className,
  );

  if (status === "error") {
    return (
      <article className={cardClass}>
        <h2 className="text-label-md text-on-surface-muted">{label}</h2>
        <ErrorState className="py-sm" onRetry={onRetry} />
      </article>
    );
  }

  const missing = value === null;
  const up = change !== null && change > 0;
  const down = change !== null && change < 0;
  const TrendIcon = down ? TrendingDownIcon : TrendingUpIcon;

  return (
    <article className={cardClass}>
      <h2 className="text-label-md text-on-surface-muted">{label}</h2>
      {missing ? (
        <>
          <p className="text-title-md text-on-surface-muted">Chưa có dữ liệu</p>
          <p className="text-label-md text-on-surface-muted">{missingHelper}</p>
        </>
      ) : (
        <>
          <p className="text-title-md font-bold whitespace-nowrap tabular-nums @min-[11rem]:text-display-number">
            <AnimatedNumber value={value} format={format} />
          </p>
          {change !== null ? (
            <p
              className={cn(
                "flex items-center gap-xs text-label-md tabular-nums",
                up && "text-success",
                down && "text-danger",
                !up && !down && "text-on-surface-muted",
              )}
            >
              {up || down ? <TrendIcon className="size-4 shrink-0" aria-hidden="true" /> : null}
              <span>
                {formatPercentChange(change)} {changeLabel}
              </span>
            </p>
          ) : null}
        </>
      )}
    </article>
  );
}
