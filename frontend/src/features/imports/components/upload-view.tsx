"use client";

import { XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageContainer } from "@/components/shell/page-container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { DropZone } from "@/components/ui/drop-zone";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/ui/status-chip";
import { userMessage } from "@/lib/api-errors";
import { formatFileSize, formatNumber } from "@/lib/format";

import { useUploadFiles } from "../hooks/use-upload-files";
import {
  ACCEPTED_EXTENSIONS,
  addFiles,
  MAX_SOURCE_NAME,
  removeFile,
  type SelectedFile,
  uploadable,
} from "../upload-files";
import { ImportStepper } from "./import-stepper";

/** "Tải dữ liệu" (F03, DESIGN.md → Screens 5): pick files, name sources, start the import. */
export function UploadView() {
  const router = useRouter();
  const [files, setFiles] = useState<SelectedFile[]>([]);
  const upload = useUploadFiles();
  const sending = upload.isPending;
  const ready = uploadable(files).length;

  const start = () => {
    upload.mutate(files, {
      onSuccess: (batch) => {
        // Every file rejected: show the server's reasons here and let the user fix the list.
        if (batch.status === "failed") {
          setFiles((current) =>
            current.map((item) => {
              const result = batch.files.find((file) => file.fileName === item.file.name);
              return result?.status === "rejected"
                ? { ...item, error: result.error ?? "File không đọc được" }
                : item;
            }),
          );
          return;
        }
        router.push(`/data/imports/${encodeURIComponent(batch.id)}`);
      },
    });
  };

  const columns: DataTableColumn<SelectedFile>[] = [
    {
      key: "file",
      header: "File",
      className: "w-[34%]",
      cell: (item) => <span className="break-all text-title-md">{item.file.name}</span>,
    },
    {
      key: "source",
      header: "Tên nguồn",
      cell: (item) =>
        item.error ? (
          <span className="text-on-surface-muted">—</span>
        ) : (
          <Input
            aria-label={`Tên nguồn của ${item.file.name}`}
            value={item.sourceName}
            maxLength={MAX_SOURCE_NAME}
            disabled={sending}
            className="h-8"
            onChange={(event) => {
              const sourceName = event.target.value;
              setFiles((current) =>
                current.map((entry) => (entry.id === item.id ? { ...entry, sourceName } : entry)),
              );
            }}
          />
        ),
    },
    {
      key: "size",
      header: "Dung lượng",
      align: "right",
      cell: (item) => <span className="tabular-nums">{formatFileSize(item.file.size)}</span>,
    },
    {
      key: "status",
      header: "Trạng thái",
      cell: (item) =>
        item.error ? (
          <span className="flex flex-col items-start gap-xs">
            <StatusChip status="failed" label="Bị từ chối" />
            <span className="text-label-md text-danger">{item.error}</span>
          </span>
        ) : sending ? (
          <StatusChip status="processing" label="Đang xử lý…" />
        ) : (
          <StatusChip status="pending" label="Chờ" />
        ),
    },
    {
      key: "remove",
      header: "",
      className: "w-12",
      cell: (item) => (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Bỏ ${item.file.name}`}
          disabled={sending}
          onClick={() => setFiles((current) => removeFile(current, item.id))}
        >
          <XIcon aria-hidden="true" />
        </Button>
      ),
    },
  ];

  return (
    <PageContainer>
      <div className="flex flex-wrap items-center justify-between gap-md pt-lg pb-md">
        <h1 className="text-headline-md">Tải dữ liệu</h1>
        <ImportStepper current={0} />
      </div>

      <div className="flex flex-col gap-md">
        <DropZone
          accept={ACCEPTED_EXTENSIONS.join(",")}
          disabled={sending}
          onFiles={(picked) => setFiles((current) => addFiles(current, picked))}
        />

        {files.length > 0 ? (
          <Card className="enter-up">
            <div className="flex items-baseline justify-between gap-md">
              <h2 className="text-title-md">File đã chọn</h2>
              <span className="text-label-md text-on-surface-muted">
                {formatNumber(files.length)} file
              </span>
            </div>
            <DataTable
              columns={columns}
              rows={files}
              rowKey={(item) => item.id}
              caption="File đã chọn"
            />
            {upload.isError ? (
              <p role="alert" className="text-body-md text-danger">
                {userMessage(upload.error, ["NO_FILES", "TOO_MANY_FILES", "WORKSPACE_ROW_LIMIT"])}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-sm">
              <Button variant="secondary" disabled={sending} onClick={() => setFiles([])}>
                Hủy
              </Button>
              <Button disabled={ready === 0 || sending} onClick={start}>
                {sending ? "Đang tải lên…" : "Bắt đầu nhập"}
              </Button>
            </div>
          </Card>
        ) : null}
      </div>
    </PageContainer>
  );
}
