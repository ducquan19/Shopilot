"use client";

import { UploadIcon } from "lucide-react";
import { useId, useRef, useState } from "react";

import { cn } from "@/lib/utils";

type DropZoneProps = {
  onFiles: (files: File[]) => void;
  /** e.g. ".xlsx,.xls,.csv,.sql" */
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  title?: string;
  helper?: string;
  className?: string;
};

/** DESIGN.md → drop-zone: dashed border, upload icon, teal tint on drag-over. */
export function DropZone({
  onFiles,
  accept = ".xlsx,.xls,.csv,.sql",
  multiple = true,
  disabled = false,
  title = "Kéo thả file vào đây hoặc chọn file",
  helper = "Hỗ trợ .xlsx, .xls, .csv, .sql · Tối đa 20 MB mỗi file · Tối đa 10 file mỗi lần",
  className,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const helperId = useId();
  const [dragging, setDragging] = useState(false);

  const emit = (list: FileList | null) => {
    if (!list || list.length === 0 || disabled) return;
    onFiles(Array.from(list));
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-describedby={helperId}
      data-dragging={dragging || undefined}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        emit(event.dataTransfer.files);
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center gap-sm rounded-lg border-2 border-dashed border-outline-strong bg-surface p-xxl text-center text-on-surface-muted transition-colors hover:border-primary data-[dragging]:border-primary data-[dragging]:bg-primary-container aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
        className,
      )}
    >
      <span className="inline-flex size-12 items-center justify-center rounded-full bg-primary-container text-primary">
        <UploadIcon className="size-6" aria-hidden="true" />
      </span>
      <span className="text-title-md text-on-surface">{title}</span>
      <span id={helperId} className="text-label-md">
        {helper}
      </span>
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        tabIndex={-1}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(event) => {
          emit(event.target.files);
          event.target.value = "";
        }}
      />
    </div>
  );
}
