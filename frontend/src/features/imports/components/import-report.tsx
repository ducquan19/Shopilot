import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { formatDate, formatNumber } from "@/lib/format";

import type { ImportReport } from "../imports.types";

type ReportRow = ImportReport["tables"][number];

const COLUMNS: DataTableColumn<ReportRow>[] = [
  { key: "table", header: "Bảng", cell: (row) => row.tableName },
  { key: "added", header: "Thêm mới", align: "right", cell: (row) => formatNumber(row.rowsAdded) },
  {
    key: "overwritten",
    header: "Ghi đè",
    align: "right",
    cell: (row) => formatNumber(row.rowsOverwritten),
  },
  {
    key: "skipped",
    header: "Bỏ qua",
    align: "right",
    cell: (row) => formatNumber(row.rowsSkipped),
  },
  {
    key: "range",
    header: "Khoảng thời gian",
    align: "right",
    cell: (row) =>
      row.dateRange ? `${formatDate(row.dateRange.start)} – ${formatDate(row.dateRange.end)}` : "—",
  },
];

/** Per-table import summary (F03): rows added, overwritten, skipped with reasons, time range. */
export function ImportReportTable({ report }: { report: ImportReport }) {
  const skipped = report.tables.flatMap((table) => table.skipReasons);
  return (
    <div className="flex flex-col gap-sm">
      <DataTable
        columns={COLUMNS}
        rows={report.tables}
        rowKey={(row) => row.tableId}
        caption="Kết quả nhập"
      />
      {skipped.map((item) => (
        <p key={item.reason} className="text-body-md text-on-surface-muted">
          {formatNumber(item.count)} dòng bị bỏ qua: {item.reason}
        </p>
      ))}
    </div>
  );
}
