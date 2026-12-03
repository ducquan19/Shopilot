"use client";

import { DatabaseIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type * as React from "react";

import { BarListCard } from "@/components/charts/bar-list-card";
import { DonutChartCard } from "@/components/charts/donut-chart-card";
import { KpiCard } from "@/components/charts/kpi-card";
import { LineChartCard } from "@/components/charts/line-chart-card";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { HangingBag } from "@/components/illustrations/hanging-bag";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { HighlightCard } from "@/components/ui/highlight-card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton, SkeletonChartCard, SkeletonKpiCard } from "@/components/ui/skeleton";
import { formatDate, formatMonth } from "@/lib/format";
import { cn } from "@/lib/utils";

import { useOverview } from "../hooks/use-overview";
import {
  changeLabel,
  isOverviewEmpty,
  kpiFormat,
  monthRangeCaption,
  periodMonths,
  PERIOD_OPTIONS,
  periodCaption,
  recommendationDetail,
} from "../overview-format";
import type { Overview, OverviewPeriod } from "../overview.types";

function Loading() {
  return (
    <div className="flex flex-col gap-md" role="status" aria-label="Đang tải">
      <div className="grid grid-cols-2 gap-md lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <SkeletonKpiCard key={index} />
        ))}
      </div>
      <Skeleton className="h-4 w-64" />
      <div className="grid grid-cols-1 gap-md lg:grid-cols-12">
        <SkeletonChartCard className="lg:col-span-8" />
        <SkeletonChartCard className="lg:col-span-4" />
      </div>
    </div>
  );
}

/** `.enter-stagger` (globals.css): a row's cards fade up 60ms apart, after `base` earlier cards. */
function stagger(base: number): React.CSSProperties {
  return { ["--base" as string]: base };
}

function Content({ overview, period }: { overview: Overview; period: OverviewPeriod }) {
  const suffix = changeLabel(period);
  const caption = periodCaption(period, overview.period);
  const highlight = periodMonths(period, overview.period, overview.monthlyRevenue);

  return (
    <>
      <section aria-label="Chỉ số chính" className="flex flex-col gap-sm">
        <div className="enter-stagger grid grid-cols-2 gap-md lg:grid-cols-4" style={stagger(0)}>
          {overview.kpis.map((kpi) => (
            <KpiCard
              key={kpi.metric}
              label={kpi.label}
              value={kpi.value}
              format={kpiFormat(kpi.metric)}
              change={suffix ? kpi.changePct : null}
              changeLabel={suffix ?? undefined}
              missingHelper={kpi.unavailableReason ?? undefined}
            />
          ))}
        </div>
        <p className="enter-up text-label-md text-on-surface-muted" style={stagger(3)}>
          {caption}, chỉ tính đơn đã hoàn thành
        </p>
      </section>

      <section
        aria-label="Biểu đồ doanh thu"
        className="enter-stagger grid grid-cols-1 gap-md lg:grid-cols-12"
        style={stagger(4)}
      >
        <LineChartCard
          className="lg:col-span-8"
          title="Doanh thu theo tháng"
          caption={monthRangeCaption(overview.monthlyRevenue)}
          highlight={highlight}
          labelPrefix="Tháng"
          data={overview.monthlyRevenue.map((item) => ({
            label: formatMonth(item.month),
            value: item.revenue,
          }))}
          status={overview.monthlyRevenue.length === 0 ? "empty" : "ready"}
          emptyDescription="Cần cột thời điểm và số tiền để vẽ biểu đồ này."
        />
        <DonutChartCard
          className="lg:col-span-4"
          title="Doanh thu theo kênh"
          caption={caption}
          data={overview.channelShare.map((item) => ({
            label: item.channel,
            value: item.revenue,
            sharePct: item.sharePct,
          }))}
          status={overview.channelShare.length === 0 ? "empty" : "ready"}
          emptyDescription="Chưa có cột kênh bán trong dữ liệu."
        />
      </section>

      <section
        aria-label="Sản phẩm và đề xuất"
        className="enter-stagger grid grid-cols-1 gap-md lg:grid-cols-12"
        style={stagger(6)}
      >
        <BarListCard
          className="lg:col-span-8"
          title="Top 10 sản phẩm"
          caption={caption}
          data={overview.topProducts.map((item) => ({ label: item.name, value: item.revenue }))}
          status={overview.topProducts.length === 0 ? "empty" : "ready"}
          emptyDescription="Chưa có cột sản phẩm trong dữ liệu."
        />
        <HighlightCard
          className="lg:col-span-4"
          items={overview.topRecommendations.map((item) => ({
            title: item.title,
            detail: recommendationDetail(item),
          }))}
        />
      </section>
    </>
  );
}

/** Tổng quan (F09, DESIGN.md → Screens 2). */
export function OverviewView() {
  const [period, setPeriod] = useState<OverviewPeriod>("last_month");
  const overview = useOverview(period);
  const data = overview.data;
  const dataEndsAt = data ? (data.anchor.dataEndsAt ?? data.anchor.date) : null;

  return (
    <PageContainer>
      <PageHeader
        title="Tổng quan"
        caption={dataEndsAt ? `Dữ liệu đến ${formatDate(dataEndsAt)}` : undefined}
        actions={
          <SegmentedControl
            label="Khoảng thời gian"
            options={PERIOD_OPTIONS}
            value={period}
            onValueChange={setPeriod}
          />
        }
      />
      <div
        className={cn(
          "flex flex-col gap-md transition-opacity duration-300",
          overview.isPlaceholderData && "opacity-60",
        )}
        aria-busy={overview.isFetching}
      >
        {overview.isPending ? (
          <Loading />
        ) : overview.isError ? (
          <Card>
            <ErrorState onRetry={() => void overview.refetch()} />
          </Card>
        ) : data && isOverviewEmpty(data) ? (
          <Card>
            <EmptyState
              icon={DatabaseIcon}
              illustration={<HangingBag files parallax={false} className="mb-xs w-20" />}
              title="Chưa có dữ liệu"
              description="Tải file Excel, CSV hoặc SQL để xem tổng quan cửa hàng."
              action={
                <Button asChild>
                  <Link href="/data/upload">Tải dữ liệu</Link>
                </Button>
              }
            />
          </Card>
        ) : data ? (
          <Content overview={data} period={period} />
        ) : null}
      </div>
    </PageContainer>
  );
}
