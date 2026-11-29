"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { SkeletonTable } from "@/components/ui/skeleton";

import { useSourceRows } from "../hooks/use-chat";
import { RowSetTable } from "@/components/ui/row-set-table";

/** "Xem dữ liệu gốc": up to 50 source rows of an answer (F08). */
export function SourceRowsDialog({
  messageId,
  onClose,
}: {
  messageId: string | null;
  onClose: () => void;
}) {
  const rows = useSourceRows(messageId);
  return (
    <Dialog open={messageId !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[calc(100vh-4rem)] max-w-[960px]">
        <DialogHeader>
          <DialogTitle>Dữ liệu gốc</DialogTitle>
          <DialogDescription>Tối đa 50 dòng đã dùng để tính câu trả lời.</DialogDescription>
        </DialogHeader>
        <div className="overflow-auto">
          {rows.isPending ? (
            <SkeletonTable rows={6} />
          ) : rows.isError ? (
            <ErrorState onRetry={() => void rows.refetch()} />
          ) : rows.data ? (
            <RowSetTable rowSet={rows.data} caption="Dữ liệu gốc" />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
