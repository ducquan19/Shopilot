"use client";

import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { errorCode, userMessage } from "@/lib/api-errors";

import { buildConfirmRequest, initialSelection, isTableReady } from "../column-mapping";
import { useConfirmImport } from "../hooks/use-import-batch";
import type { ImportBatch, SemanticRole, TableSelection } from "../imports.types";
import { StagedTableCard } from "./staged-table-card";

/** Step 2: review detected roles and import (F04). */
export function ColumnConfirmation({ batch }: { batch: ImportBatch }) {
  const [selections, setSelections] = useState<Record<string, TableSelection>>(() =>
    Object.fromEntries(batch.tables.map((table) => [table.stagedTableId, initialSelection(table)])),
  );
  const confirm = useConfirmImport(batch.id);

  const request = buildConfirmRequest(batch.tables, selections);
  const needsConfirmation = batch.tables.some((table) => table.requiresConfirmation);
  const pendingTables = batch.tables.filter(
    (table) => !isTableReady(selections[table.stagedTableId] ?? {}),
  ).length;

  const setRole = (tableId: string, columnName: string, role: SemanticRole | null) =>
    setSelections((current) => ({
      ...current,
      [tableId]: { ...current[tableId], [columnName]: role },
    }));

  const submitError = confirm.isError
    ? errorCode(confirm.error) === "INVALID_BATCH_STATUS"
      ? userMessage(confirm.error, ["INVALID_BATCH_STATUS"])
      : userMessage(confirm.error, ["DUPLICATE_ROLE", "MISSING_CONFIRMATION"])
    : null;

  return (
    <div className="flex flex-col gap-md pb-xxl">
      {batch.tables.map((table) => (
        <StagedTableCard
          key={table.stagedTableId}
          table={table}
          selection={selections[table.stagedTableId] ?? {}}
          onRoleChange={(column, role) => setRole(table.stagedTableId, column, role)}
        />
      ))}

      <div className="sticky bottom-0 z-10 -mx-xs flex flex-wrap items-center justify-between gap-md rounded-lg border border-outline bg-surface px-lg py-md shadow-overlay">
        <p className="text-body-md text-on-surface-muted" role="status">
          {submitError ?? (pendingTables > 0 ? `Còn ${pendingTables} bảng cần chọn vai trò` : "")}
        </p>
        <div className="flex gap-sm">
          <Button variant="secondary" asChild>
            <Link href="/data/upload">Quay lại</Link>
          </Button>
          <Button
            disabled={!request || confirm.isPending}
            aria-busy={confirm.isPending}
            onClick={() => request && confirm.mutate(request)}
          >
            {confirm.isPending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
            {needsConfirmation ? "Xác nhận và nhập" : "Xác nhận tất cả"}
          </Button>
        </div>
      </div>
    </div>
  );
}
