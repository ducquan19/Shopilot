import { Card } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { StatusChip } from "@/components/ui/status-chip";
import { formatFileSize } from "@/lib/format";

import type { ImportBatch } from "../imports.types";

type BatchFile = ImportBatch["files"][number];

/** Files of a batch with their per-file status (F03): rejected files show the server's reason. */
export function BatchFiles({ batch }: { batch: ImportBatch }) {
  const reading = batch.status === "processing";
  const columns: DataTableColumn<BatchFile>[] = [
    {
      key: "file",
      header: "File",
      cell: (file) => <span className="break-all text-title-md">{file.fileName}</span>,
    },
    { key: "source", header: "Tên nguồn", cell: (file) => file.sourceName },
    {
      key: "size",
      header: "Dung lượng",
      align: "right",
      cell: (file) => <span className="tabular-nums">{formatFileSize(file.sizeBytes)}</span>,
    },
    {
      key: "status",
      header: "Trạng thái",
      cell: (file) =>
        file.status === "rejected" ? (
          <span className="flex flex-col items-start gap-xs">
            <StatusChip status="failed" label="Bị từ chối" />
            {file.error ? <span className="text-label-md text-danger">{file.error}</span> : null}
          </span>
        ) : reading ? (
          <StatusChip status="processing" label="Đang xử lý…" />
        ) : (
          <StatusChip status="success" label="Đã đọc" />
        ),
    },
  ];

  return (
    <Card aria-label="File đã tải lên">
      <h2 className="text-title-md">File đã tải lên</h2>
      <DataTable
        columns={columns}
        rows={batch.files}
        rowKey={(file) => file.fileName}
        caption="File đã tải lên"
      />
    </Card>
  );
}
