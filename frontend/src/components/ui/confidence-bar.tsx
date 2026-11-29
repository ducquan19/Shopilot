import { cn } from "@/lib/utils";

/** Bar color for a column-detection confidence (DESIGN.md: ≥ 90% green, 60–89% amber, < 60% red). */
export function confidenceTone(percent: number): "high" | "medium" | "low" {
  if (percent >= 90) return "high";
  if (percent >= 60) return "medium";
  return "low";
}

const BAR: Record<ReturnType<typeof confidenceTone>, string> = {
  high: "bg-success",
  medium: "bg-accent",
  low: "bg-danger",
};

const TEXT: Record<ReturnType<typeof confidenceTone>, string> = {
  high: "text-success",
  medium: "text-on-accent-container",
  low: "text-danger",
};

/** Thin confidence bar with the percentage, used when confirming column roles. */
export function ConfidenceBar({ value, className }: { value: number; className?: string }) {
  const percent = Math.min(100, Math.max(0, Math.round(value)));
  const tone = confidenceTone(percent);
  return (
    <div className={cn("flex items-center gap-sm", className)}>
      <div
        role="meter"
        aria-label="Độ tin cậy"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-muted"
      >
        <div className={cn("h-full rounded-full", BAR[tone])} style={{ width: `${percent}%` }} />
      </div>
      <span className={cn("w-9 text-right text-label-md tabular-nums", TEXT[tone])}>
        {percent}%
      </span>
    </div>
  );
}
