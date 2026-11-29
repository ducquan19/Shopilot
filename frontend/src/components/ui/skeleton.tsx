import type * as React from "react";

import { cn } from "@/lib/utils";

/** Loading placeholder block. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("animate-pulse rounded-md bg-surface-muted", className)}
      {...props}
    />
  );
}

/** Lines of text, the last one shorter. */
function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-sm", className)} aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} className={cn("h-3.5", index === lines - 1 ? "w-3/5" : "w-full")} />
      ))}
    </div>
  );
}

/** Same footprint as a KpiCard. */
function SkeletonKpiCard({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Đang tải"
      className={cn(
        "flex flex-col gap-sm rounded-lg border border-outline bg-surface p-5 shadow-card",
        className,
      )}
    >
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-4 w-32" />
    </div>
  );
}

/** Same footprint as a chart card (chart height 240px). */
function SkeletonChartCard({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Đang tải"
      className={cn(
        "flex flex-col gap-md rounded-lg border border-outline bg-surface p-lg shadow-card",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-sm">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-24" />
      </div>
      <Skeleton className="h-60 w-full" />
    </div>
  );
}

/** Same footprint as a DataTable. */
function SkeletonTable({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div
      role="status"
      aria-label="Đang tải"
      className={cn("overflow-hidden rounded-md border border-outline bg-surface", className)}
    >
      <Skeleton className="h-9 w-full rounded-none" />
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex h-12 items-center gap-md border-t border-outline px-md">
          <Skeleton className="h-3.5 w-2/5" />
          <Skeleton className="ml-auto h-3.5 w-1/5" />
          <Skeleton className="h-3.5 w-1/6" />
        </div>
      ))}
    </div>
  );
}

export { Skeleton, SkeletonChartCard, SkeletonKpiCard, SkeletonTable, SkeletonText };
