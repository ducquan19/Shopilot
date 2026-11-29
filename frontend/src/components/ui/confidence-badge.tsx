import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils";

export type ConfidenceLevel = "high" | "medium" | "low";

const LABELS: Record<ConfidenceLevel, string> = {
  high: "Độ tin cậy: Cao",
  medium: "Độ tin cậy: Trung bình",
  low: "Độ tin cậy: Thấp",
};

/** DESIGN.md → badge-confidence-high / -medium / -low. */
const confidenceBadgeVariants = cva(
  "inline-flex items-center rounded-full px-sm py-0.5 text-label-md whitespace-nowrap",
  {
    variants: {
      level: {
        high: "bg-success-container text-success",
        medium: "bg-accent-container text-on-accent-container",
        low: "bg-surface-muted text-on-surface-muted",
      },
    },
  },
);

export function ConfidenceBadge({
  level,
  className,
}: {
  level: ConfidenceLevel;
  className?: string;
}) {
  return <span className={cn(confidenceBadgeVariants({ level }), className)}>{LABELS[level]}</span>;
}
