"use client";

import type { components } from "@shopilot/api-types";
import { FileStackIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SkeletonTable } from "@/components/ui/skeleton";
import { type Status, StatusChip } from "@/components/ui/status-chip";
import { GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";
import { formatDateTime } from "@/lib/format";

import { useDeleteImport, useImportBatches } from "../hooks/use-data";

type Batch = components["schemas"]["ImportBatchSummary"];

/** Status chips (DESIGN.md → Status chips). */
export const BATCH_STATUS: Record<Batch["status"], { status: Status; label: string }> = {
  processing: { status: "processing", label: "Đang xử lý…" },
  needs_confirmation: { status: "pending", label: "Chờ xác nhận" },
  committing: { status: "processing", label: "Đang xử lý…" },
  completed: { status: "success", label: "Hoàn tất" },
  failed: { status: "failed", label: "Thất bại" },
};

/** "Lần nhập": batches with status and "Xóa" (F06). */
export function BatchesTab() {
  const batches = useImportBatches();
  const remove = useDeleteImport();
  const [toDelete, setToDelete] = useState<Batch | null>(null);

  const columns: DataTableColumn<Batch>[] = [
    {
      key: "time",
      header: "Thời điểm",
      cell: (row) => formatDateTime(row.createdAt),
      className: "whitespace-nowrap tabular-nums",
    },
    { key: "files", header: "File", cell: (row) => row.fileNames.join(", ") },
    {
      key: "status",
      header: "Trạng thái",
      cell: (row) => {
        const chip = <StatusChip {...BATCH_STATUS[row.status]} />;
        return row.status === "needs_confirmation" ? (
          <Link href={`/data/imports/${row.id}`} className="inline-flex" aria-label="Xác nhận cột">
            {chip}
          </Link>
        ) : (
          chip
        );
      },
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      cell: (row) => (
        <Button
          variant="ghost"
          className="text-danger hover:bg-danger-container hover:text-danger"
          aria-label={`Xóa lần nhập ${row.fileNames.join(", ")}`}
          onClick={() => setToDelete(row)}
        >
          Xóa
        </Button>
      ),
    },
  ];

  if (batches.isPending) return <SkeletonTable rows={3} />;
  if (batches.isError) return <ErrorState onRetry={() => void batches.refetch()} />;
  const list = batches.data ?? [];
  if (list.length === 0) {
    return <EmptyState icon={FileStackIcon} title="Chưa có lần nhập nào" />;
  }

  return (
    <>
      <DataTable columns={columns} rows={list} rowKey={(row) => row.id} caption="Lần nhập" />
      {remove.isError ? (
        <p role="alert" className="pt-sm text-label-md text-danger">
          {GENERIC_ERROR_MESSAGE}
        </p>
      ) : null}
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => (open ? undefined : setToDelete(null))}
        title="Xóa lần nhập?"
        description="Toàn bộ dòng dữ liệu của lần nhập này sẽ bị xóa; các dòng của lần nhập trước mà lần này đã ghi đè sẽ được khôi phục. Đề xuất sẽ được tính lại. Không thể hoàn tác."
        confirmLabel="Xóa"
        destructive
        pending={remove.isPending}
        onConfirm={() =>
          toDelete && remove.mutate(toDelete.id, { onSettled: () => setToDelete(null) })
        }
      />
    </>
  );
}
