"use client";

import { FileSearchIcon, Loader2Icon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { PageContainer } from "@/components/shell/page-container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SkeletonTable } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";

import { useImportBatch } from "../hooks/use-import-batch";
import type { ImportBatch } from "../imports.types";
import { BatchFiles } from "./batch-files";
import { ColumnConfirmation } from "./column-confirmation";
import { ImportCompleted } from "./import-completed";
import { ImportStepper } from "./import-stepper";

function step(batch: ImportBatch | undefined): 0 | 1 | 2 {
  if (!batch || batch.status === "processing") return 0;
  if (batch.status === "needs_confirmation") return 1;
  return 2;
}

function Header({ batch }: { batch: ImportBatch | undefined }) {
  const confirming = batch?.status === "needs_confirmation";
  return (
    <div className="flex flex-wrap items-center justify-between gap-md pt-lg pb-md">
      <div className="flex flex-col gap-xs">
        <h1 className="text-headline-md">{confirming ? "Xác nhận cột" : "Nhập dữ liệu"}</h1>
        {confirming ? (
          <p className="text-body-md text-on-surface-muted">
            Shopilot đã nhận dạng các cột. Kiểm tra những cột được đánh dấu trước khi nhập.
          </p>
        ) : null}
      </div>
      <ImportStepper current={step(batch)} />
    </div>
  );
}

function Working({ label }: { label: string }) {
  return (
    <Card className="items-center py-xxl text-center" role="status">
      <Loader2Icon className="size-8 animate-spin text-primary" aria-hidden="true" />
      <p className="text-title-md">{label}</p>
    </Card>
  );
}

/** /data/imports/[batchId]: column confirmation, then report and product merge (F04, F05). */
export function ImportBatchView({ batchId }: { batchId: string }) {
  const batch = useImportBatch(batchId);
  const data = batch.data;

  let body: ReactNode;
  if (batch.isPending) {
    body = <SkeletonTable rows={6} />;
  } else if (batch.isError) {
    body =
      batch.error instanceof ApiError && batch.error.status === 404 ? (
        <Card>
          <EmptyState
            icon={FileSearchIcon}
            title="Không tìm thấy lần nhập này"
            action={
              <Button asChild>
                <Link href="/data/upload">Tải dữ liệu</Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <Card>
          <ErrorState onRetry={() => void batch.refetch()} />
        </Card>
      );
  } else if (data?.status === "processing") {
    body = (
      <div className="flex flex-col gap-md">
        <Working label="Đang đọc file…" />
        {data.files.length > 0 ? <BatchFiles batch={data} /> : null}
      </div>
    );
  } else if (data?.status === "committing") {
    body = <Working label="Đang nhập dữ liệu…" />;
  } else if (data?.status === "failed") {
    body = (
      <Card>
        <ErrorState title={data.error ?? "Có lỗi, vui lòng thử lại"} />
        <div className="flex justify-center">
          <Button asChild>
            <Link href="/data/upload">Tải lại file</Link>
          </Button>
        </div>
      </Card>
    );
  } else if (data?.status === "needs_confirmation") {
    body = <ColumnConfirmation batch={data} />;
  } else if (data) {
    body = <ImportCompleted batch={data} />;
  }

  // Files the server refused stay visible on later steps; the other files are still imported (F03).
  const rejected =
    data && data.status !== "processing" && data.files.some((file) => file.status === "rejected");

  return (
    <PageContainer>
      <Header batch={data} />
      <div className="flex flex-col gap-md">
        {rejected ? <BatchFiles batch={data} /> : null}
        {/* Each phase (reading → confirming → importing → done) fades up as it arrives. */}
        <div key={data?.status ?? (batch.isPending ? "loading" : "error")} className="enter-up">
          {body}
        </div>
      </div>
    </PageContainer>
  );
}
