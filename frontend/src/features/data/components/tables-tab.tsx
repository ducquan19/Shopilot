"use client";

import type { components } from "@shopilot/api-types";
import { DatabaseIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { HangingBag } from "@/components/illustrations/hanging-bag";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { RowSetTable } from "@/components/ui/row-set-table";
import { SkeletonTable } from "@/components/ui/skeleton";
import { formatDate, formatNumber } from "@/lib/format";
import { ROLE_LABELS, TABLE_KIND_SHORT_LABELS } from "@/lib/role-labels";

import { useTableRows, useTables } from "../hooks/use-data";

type Table = components["schemas"]["DataTable"];

const COLUMNS: DataTableColumn<Table>[] = [
  { key: "name", header: "Bảng", cell: (row) => <span className="text-title-md">{row.name}</span> },
  { key: "source", header: "Nguồn", cell: (row) => row.sourceName },
  { key: "kind", header: "Loại", cell: (row) => TABLE_KIND_SHORT_LABELS[row.kind] },
  { key: "rows", header: "Số dòng", align: "right", cell: (row) => formatNumber(row.rowCount) },
  {
    key: "range",
    header: "Khoảng thời gian",
    cell: (row) =>
      row.dateRange ? `${formatDate(row.dateRange.start)} – ${formatDate(row.dateRange.end)}` : "—",
    className: "whitespace-nowrap tabular-nums",
  },
  {
    key: "roles",
    header: "Vai trò đã gán",
    // Wide enough that the role chips don't stack into tall rows on narrow screens.
    className: "min-w-60",
    cell: (row) => (
      <span className="flex flex-wrap gap-xs">
        {row.columns.flatMap((column) =>
          column.role ? [<Chip key={column.name}>{ROLE_LABELS[column.role]}</Chip>] : [],
        )}
      </span>
    ),
  },
];

function TableRowsDialog({ table, onClose }: { table: Table | null; onClose: () => void }) {
  const rows = useTableRows(table?.id ?? null);
  return (
    <Dialog open={table !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[calc(100vh-4rem)] max-w-[1120px]">
        <DialogHeader>
          <DialogTitle>{table?.name}</DialogTitle>
          <DialogDescription>Xem 50 dòng đầu</DialogDescription>
        </DialogHeader>
        <div className="overflow-auto">
          {rows.isPending ? (
            <SkeletonTable rows={8} />
          ) : rows.isError ? (
            <ErrorState onRetry={() => void rows.refetch()} />
          ) : rows.data ? (
            <RowSetTable rowSet={rows.data} caption={table?.name} />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** "Bảng dữ liệu": table list; clicking a table shows its first 50 rows (F06). */
export function TablesTab() {
  const tables = useTables();
  const [open, setOpen] = useState<Table | null>(null);

  if (tables.isPending) return <SkeletonTable rows={4} />;
  if (tables.isError) return <ErrorState onRetry={() => void tables.refetch()} />;
  const list = tables.data ?? [];
  if (list.length === 0) {
    return (
      <EmptyState
        icon={DatabaseIcon}
        illustration={<HangingBag files parallax={false} className="mb-xs w-20" />}
        title="Chưa có dữ liệu"
        description="Tải file Excel, CSV hoặc SQL để bắt đầu."
        action={
          <Button asChild>
            <Link href="/data/upload">Tải dữ liệu</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-sm">
      <DataTable
        columns={COLUMNS}
        rows={list}
        rowKey={(row) => row.id}
        caption="Bảng dữ liệu"
        onRowClick={setOpen}
      />
      <p className="text-label-md text-on-surface-muted">Nhấp vào một bảng để xem 50 dòng đầu.</p>
      <TableRowsDialog table={open} onClose={() => setOpen(null)} />
    </div>
  );
}
