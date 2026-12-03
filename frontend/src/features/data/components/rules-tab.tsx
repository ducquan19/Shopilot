"use client";

import type { components } from "@shopilot/api-types";
import { ListChecksIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SkeletonTable } from "@/components/ui/skeleton";
import { GENERIC_ERROR_MESSAGE, userMessage } from "@/lib/api-errors";
import { formatDateTime } from "@/lib/format";

import { useDeleteRule, useRules, useUpdateRule } from "../hooks/use-data";

type Rule = components["schemas"]["WorkspaceRule"];

/** When a change takes effect (domains §4.1). */
export const APPLIES_TO_NOTE: Record<Rule["appliesTo"], string> = {
  immediately: "Áp dụng ngay",
  next_import: "Áp dụng cho lần nhập sau",
};

function OptionSelect({
  rule,
  disabled,
  onChange,
}: {
  rule: Rule;
  disabled: boolean;
  onChange: (option: string) => void;
}) {
  return (
    <select
      aria-label={`Lựa chọn cho ${rule.subject}`}
      value={rule.option}
      // The select is as wide as its column; long labels are cut, so show the whole one on hover.
      title={rule.options.find((option) => option.value === rule.option)?.label}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className="h-10 w-full min-w-56 cursor-pointer truncate rounded-md border border-outline-strong bg-surface px-3 text-body-md text-on-surface focus-visible:border-primary focus-visible:outline-none disabled:cursor-wait disabled:opacity-60"
    >
      {rule.options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

/** "Quy tắc dữ liệu": the workspace rulebook; change the option or delete a rule (F06). */
export function RulesTab() {
  const rules = useRules();
  const update = useUpdateRule();
  const remove = useDeleteRule();
  const [toDelete, setToDelete] = useState<Rule | null>(null);

  const columns: DataTableColumn<Rule>[] = [
    // File and date sit under the subject, so the table fits without hiding "Thao tác".
    {
      key: "subject",
      header: "Áp dụng cho",
      cell: (row) => (
        <div className="flex flex-col gap-xs">
          <span className="text-title-md">{row.subject}</span>
          <span className="text-label-md text-on-surface-muted">
            {row.sourceFileName ? (
              <>
                {row.sourceFileName}
                <span aria-hidden="true"> · </span>
              </>
            ) : null}
            Tạo{" "}
            <time dateTime={row.createdAt} className="tabular-nums">
              {formatDateTime(row.createdAt)}
            </time>
          </span>
        </div>
      ),
      className: "w-[40%] min-w-[240px]",
    },
    {
      key: "option",
      header: "Lựa chọn",
      cell: (row) => (
        <div className="flex flex-col gap-xs">
          <OptionSelect
            rule={row}
            disabled={update.isPending && update.variables.ruleId === row.id}
            onChange={(option) => update.mutate({ ruleId: row.id, option })}
          />
          <span className="text-label-md text-on-surface-muted">
            {APPLIES_TO_NOTE[row.appliesTo]}
          </span>
        </div>
      ),
      className: "min-w-[280px]",
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      // Pinned to the right edge, so "Xóa" stays visible while the table scrolls on mobile.
      className: "sticky right-0 w-px bg-inherit max-sm:border-l max-sm:border-outline",
      cell: (row) => (
        <Button
          variant="ghost"
          className="text-danger hover:bg-danger-container hover:text-danger"
          aria-label={`Xóa quy tắc ${row.subject}`}
          onClick={() => setToDelete(row)}
        >
          Xóa
        </Button>
      ),
    },
  ];

  if (rules.isPending) return <SkeletonTable rows={3} />;
  if (rules.isError) return <ErrorState onRetry={() => void rules.refetch()} />;
  const list = rules.data ?? [];
  if (list.length === 0) {
    return <EmptyState icon={ListChecksIcon} title="Chưa có quy tắc nào" />;
  }

  const error = update.isError
    ? userMessage(update.error, ["INVALID_ANSWER"])
    : remove.isError
      ? GENERIC_ERROR_MESSAGE
      : null;

  return (
    <>
      <DataTable columns={columns} rows={list} rowKey={(row) => row.id} caption="Quy tắc dữ liệu" />
      {error ? (
        <p role="alert" className="pt-sm text-label-md text-danger">
          {error}
        </p>
      ) : null}
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => (open ? undefined : setToDelete(null))}
        title="Xóa quy tắc?"
        description={
          toDelete
            ? `Quy tắc “${toDelete.subject}” sẽ bị xóa. Shopilot sẽ hỏi lại ở lần nhập sau cần đến nó.`
            : ""
        }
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
