"use client";

import { CalendarRangeIcon, CircleCheckIcon, FileDownIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { PageContainer } from "@/components/shell/page-container";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { RecommendationCard } from "@/components/ui/recommendation-card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate } from "@/lib/format";
import { useMe } from "@/lib/session";

import { useRecommendationFeedback, useRecommendations } from "../hooks/use-recommendations";
import {
  AREA_LABELS,
  chatHref,
  DEFAULT_HORIZON,
  evidenceLabel,
  HORIZON_OPTIONS,
  impactLabel,
  impactNote,
} from "../recommendation-format";
import type { Horizon, RecommendationList } from "../recommendations.types";
import { RecommendationsReport } from "./recommendations-report";

const YEAR_UNAVAILABLE_TEXT =
  "Dữ liệu hiện có chưa đủ 12 tháng hoàn chỉnh để phân tích xu hướng theo năm.";

function isHorizon(value: string): value is Horizon {
  return HORIZON_OPTIONS.some((option) => option.value === value);
}

function Loading() {
  return (
    <div role="status" aria-label="Đang tải" className="grid grid-cols-1 gap-md lg:grid-cols-2">
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} className="h-80 rounded-lg" />
      ))}
    </div>
  );
}

function HorizonPanel({ horizon, onShowMonth }: { horizon: Horizon; onShowMonth: () => void }) {
  const router = useRouter();
  const list = useRecommendations(horizon);
  const feedback = useRecommendationFeedback(horizon);

  if (list.isPending) return <Loading />;
  if (list.isError) {
    return (
      <Card>
        <ErrorState onRetry={() => void list.refetch()} />
      </Card>
    );
  }

  const data = list.data;
  if (!data.available) {
    return (
      <Card>
        <EmptyState
          icon={CalendarRangeIcon}
          title="Cần ít nhất 12 tháng dữ liệu"
          description={data.unavailableReason ?? YEAR_UNAVAILABLE_TEXT}
          action={
            <Button asChild>
              <Link href="/data/upload">Tải thêm dữ liệu</Link>
            </Button>
          }
        />
      </Card>
    );
  }

  if (data.items.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={CircleCheckIcon}
          title="Chưa phát hiện điểm cần chú ý"
          description={data.emptyReason ?? undefined}
          action={
            horizon === "month" ? undefined : (
              <Button variant="secondary" onClick={onShowMonth}>
                Xem đề xuất Tháng này
              </Button>
            )
          }
        />
      </Card>
    );
  }

  return (
    <div className="enter-stagger grid grid-cols-1 items-stretch gap-md lg:grid-cols-2">
      {data.items.map((item) => {
        const question = item.evidence[0]?.question;
        return (
          <RecommendationCard
            key={item.id}
            area={AREA_LABELS[item.area]}
            title={item.title}
            confidence={item.confidence}
            finding={item.finding}
            evidence={item.evidence.map(evidenceLabel)}
            onAskChatbot={question ? () => router.push(chatHref(question)) : undefined}
            action={item.action}
            impact={impactLabel(item.impactVnd)}
            note={impactNote(item)}
            assumptions={item.assumptions}
            method={item.method}
            feedback={item.feedback}
            onFeedback={(value) => feedback.mutate({ id: item.id, value })}
          />
        );
      })}
    </div>
  );
}

/** "Bao-cao-de-xuat-14-09-2026": the browser names the saved PDF after the document title. */
function reportFileTitle(date: Date): string {
  return `Bao-cao-de-xuat-${formatDate(date).replaceAll("/", "-")}`;
}

/**
 * "Xuất PDF" (F14): renders the report of every horizon, switches to the light theme so it
 * prints on white, opens the browser's print dialog ("Lưu dưới dạng PDF"), then restores the
 * page once the dialog closes.
 */
function usePrintReport() {
  const [exportedAt, setExportedAt] = useState<Date | null>(null);

  useEffect(() => {
    if (!exportedAt) return;
    const root = document.documentElement;
    const theme = root.dataset.theme;
    const title = document.title;
    let done = false;
    const restore = () => {
      if (done) return;
      done = true;
      if (theme === undefined) delete root.dataset.theme;
      else root.dataset.theme = theme;
      document.title = title;
      setExportedAt(null);
    };
    root.dataset.theme = "light";
    document.title = reportFileTitle(exportedAt);
    window.addEventListener("afterprint", restore, { once: true });
    window.print();
    return () => {
      window.removeEventListener("afterprint", restore);
      restore();
    };
  }, [exportedAt]);

  return { exportedAt, print: () => setExportedAt(new Date()) };
}

/** Đề xuất (F10, DESIGN.md → Screens 4). */
export function RecommendationsView() {
  const [horizon, setHorizon] = useState<Horizon>(DEFAULT_HORIZON);
  // Same query as the active tab, so the caption comes with the list (cached per horizon).
  const dataEndsAt = useRecommendations(horizon).data?.dataEndsAt ?? null;
  // Every horizon goes into the PDF (fixed order, one query per tab, shared with the tabs' cache).
  const day = useRecommendations("day").data;
  const month = useRecommendations("month").data;
  const year = useRecommendations("year").data;
  const lists: Record<Horizon, RecommendationList> | null =
    day && month && year ? { day, month, year } : null;
  const workspaceName = useMe().data?.workspace.name;
  const report = usePrintReport();

  return (
    <>
      <PageContainer className="print:hidden">
        <PageHeader
          title="Đề xuất"
          caption={dataEndsAt ? `Dựa trên dữ liệu đến ${formatDate(dataEndsAt)}` : undefined}
          actions={
            <Button variant="secondary" disabled={!lists} onClick={report.print}>
              <FileDownIcon aria-hidden="true" />
              Xuất PDF
            </Button>
          }
        />
        <Tabs
          value={horizon}
          onValueChange={(value) => {
            if (isHorizon(value)) setHorizon(value);
          }}
        >
          <TabsList aria-label="Khoảng thời gian đề xuất">
            {HORIZON_OPTIONS.map((option) => (
              <TabsTrigger key={option.value} value={option.value}>
                {option.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {HORIZON_OPTIONS.map((option) => (
            <TabsContent key={option.value} value={option.value}>
              <HorizonPanel horizon={option.value} onShowMonth={() => setHorizon("month")} />
            </TabsContent>
          ))}
        </Tabs>
      </PageContainer>
      {lists && report.exportedAt ? (
        <RecommendationsReport
          workspaceName={workspaceName}
          lists={lists}
          dataEndsAt={month?.dataEndsAt ?? dataEndsAt}
          exportedAt={report.exportedAt}
        />
      ) : null}
    </>
  );
}
