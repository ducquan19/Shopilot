import { ChartColumnIcon } from "lucide-react";
import type * as React from "react";

import { Card, CardCaption, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SkeletonChartCard } from "@/components/ui/skeleton";

export type DataStatus = "ready" | "loading" | "empty" | "error";

export type ChartCardStateProps = {
  status?: DataStatus;
  emptyTitle?: string;
  emptyDescription?: string;
  onRetry?: () => void;
};

type ChartCardProps = ChartCardStateProps & {
  title: string;
  /** Period caption, e.g. "Tháng 10/2026". */
  caption?: string;
  children: React.ReactNode;
  className?: string;
};

/** DESIGN.md → Chart card: title, optional period caption, chart; with loading/empty/error states. */
export function ChartCard({
  title,
  caption,
  status = "ready",
  emptyTitle = "Chưa có dữ liệu",
  emptyDescription,
  onRetry,
  children,
  className,
}: ChartCardProps) {
  if (status === "loading") return <SkeletonChartCard className={className} />;
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {caption ? <CardCaption>{caption}</CardCaption> : null}
      </CardHeader>
      {status === "empty" ? (
        <EmptyState icon={ChartColumnIcon} title={emptyTitle} description={emptyDescription} />
      ) : status === "error" ? (
        <ErrorState onRetry={onRetry} />
      ) : (
        children
      )}
    </Card>
  );
}
