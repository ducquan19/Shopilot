import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils";

/** DESIGN.md → Status chips. */
export type Status = "success" | "processing" | "pending" | "failed";

const statusChipVariants = cva(
  "inline-flex items-center gap-xs rounded-full px-sm py-0.5 text-label-md whitespace-nowrap",
  {
    variants: {
      status: {
        success: "bg-success-container text-success",
        processing: "bg-primary-container text-primary",
        pending: "bg-surface-muted text-on-surface-muted",
        failed: "bg-danger-container text-danger",
      },
    },
  },
);

type StatusChipProps = {
  status: Status;
  /** Vietnamese label: "Đã đọc", "Hoàn tất", "Đang xử lý…", "Chờ", "Chờ xác nhận", "Bị từ chối", "Thất bại". */
  label: string;
  /** For `processing`: progress 0–100, shown as a thin bar under the chip. */
  progress?: number;
  className?: string;
};

export function StatusChip({ status, label, progress, className }: StatusChipProps) {
  const chip = (
    <span className={cn(statusChipVariants({ status }), className)}>
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 shrink-0 rounded-full bg-current",
          status === "processing" && "animate-status-pulse motion-reduce:animate-none",
        )}
      />
      {label}
    </span>
  );
  if (status !== "processing" || progress === undefined) return chip;

  const value = Math.min(100, Math.max(0, Math.round(progress)));
  return (
    <span className="inline-flex min-w-32 flex-col gap-xs">
      <span className="flex items-center justify-between gap-sm">
        {chip}
        <span className="text-label-md text-primary tabular-nums">{value}%</span>
      </span>
      <span
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className="h-1 w-full overflow-hidden rounded-full bg-surface-muted"
      >
        <span className="block h-full rounded-full bg-primary" style={{ width: `${value}%` }} />
      </span>
    </span>
  );
}
