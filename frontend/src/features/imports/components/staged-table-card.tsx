"use client";

import { ChevronDownIcon, TriangleAlertIcon } from "lucide-react";
import { useId, useState } from "react";

import { Chip } from "@/components/ui/chip";
import { ConfidenceBar } from "@/components/ui/confidence-bar";
import { formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

import { duplicateRoles, needsReview, roleConflicts } from "../column-mapping";
import type { SemanticRole, StagedColumn, StagedTable, TableSelection } from "../imports.types";
import { ROLE_LABELS, TABLE_KIND_LABELS } from "@/lib/role-labels";
import { RoleSelect } from "./role-select";

type StagedTableCardProps = {
  table: StagedTable;
  selection: TableSelection;
  onRoleChange: (columnName: string, role: SemanticRole | null) => void;
};

/** Sample values in Vietnamese formats (DESIGN.md: "398.000đ", "1.186"). */
function formatSample(
  value: string | number | boolean | null,
  dataType: StagedColumn["dataType"],
): string {
  if (value === null) return "—";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "number")
    return dataType === "money" ? formatMoney(value) : formatNumber(value);
  return value;
}

/** One detected table with its columns and roles (F04, DESIGN.md → Screens 6). */
export function StagedTableCard({ table, selection, onRoleChange }: StagedTableCardProps) {
  const [expanded, setExpanded] = useState(table.requiresConfirmation);
  const bodyId = useId();
  const conflicts = roleConflicts(table, selection);
  const duplicates = new Set(duplicateRoles(selection));
  const meta = [table.fileName, table.sheetName ? `Sheet ${table.sheetName}` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <section
      aria-label={table.name}
      className="overflow-hidden rounded-lg border border-outline bg-surface shadow-card"
    >
      <header className="flex flex-wrap items-center justify-between gap-md px-lg py-md">
        <div className="flex flex-col gap-xs">
          <div className="flex flex-wrap items-center gap-sm">
            <h2 className="text-title-md">{table.name}</h2>
            <Chip>{TABLE_KIND_LABELS[table.kind]}</Chip>
          </div>
          <p className="text-label-md text-on-surface-muted">{meta}</p>
        </div>
        <div className="flex items-center gap-md">
          {table.mappingReused ? (
            <span className="text-body-md text-on-surface-muted">
              Dùng lại cách nhận dạng lần trước
            </span>
          ) : null}
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={bodyId}
            aria-label={expanded ? `Thu gọn ${table.name}` : `Mở rộng ${table.name}`}
            onClick={() => setExpanded((open) => !open)}
            className="inline-flex size-10 cursor-pointer items-center justify-center rounded-md text-on-surface-muted hover:bg-surface-muted hover:text-on-surface"
          >
            <ChevronDownIcon
              className={cn("size-5 transition-transform", expanded && "rotate-180")}
              aria-hidden="true"
            />
          </button>
        </div>
      </header>

      {table.warnings.length > 0 ? (
        <ul className="flex flex-col gap-xs border-t border-outline bg-accent-container px-lg py-sm text-body-md text-on-accent-container">
          {table.warnings.map((warning) => (
            <li key={warning} className="flex items-start gap-sm">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {warning}
            </li>
          ))}
        </ul>
      ) : null}

      {expanded ? (
        <div id={bodyId} className="enter-up border-t border-outline">
          {conflicts.map((conflict) => (
            <p
              key={conflict.role}
              role="status"
              className="flex items-center gap-sm border-b border-outline bg-accent-container px-lg py-sm text-title-md text-on-accent-container"
            >
              <TriangleAlertIcon className="size-4 shrink-0" aria-hidden="true" />
              Có {conflict.columns.length} cột có thể là {ROLE_LABELS[conflict.role]} — hãy chọn một
            </p>
          ))}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-outline bg-surface-muted">
                  {["Cột trong file", "Giá trị mẫu", "Vai trò", "Độ tin cậy"].map((header) => (
                    <th
                      key={header}
                      scope="col"
                      className="px-md py-3 text-label-md text-on-surface-muted"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {table.columns.map((column) => {
                  const choice = selection[column.name];
                  const flagged = table.requiresConfirmation && needsReview(column, selection);
                  const invalid = choice === undefined || (choice ? duplicates.has(choice) : false);
                  return (
                    <tr
                      key={column.name}
                      className={cn(
                        flagged ? "bg-accent-container" : "bg-surface hover:bg-surface-muted",
                      )}
                    >
                      <th
                        scope="row"
                        className={cn(
                          "px-md py-3 text-left",
                          flagged
                            ? "text-title-md text-on-accent-container"
                            : "text-body-md font-normal",
                        )}
                      >
                        {column.name}
                      </th>
                      <td
                        className={cn(
                          "max-w-[280px] px-md py-3 text-body-md tabular-nums",
                          flagged ? "text-on-accent-container" : "text-on-surface-muted",
                        )}
                      >
                        {column.samples
                          .slice(0, 2)
                          .map((sample) => formatSample(sample, column.dataType))
                          .join(" · ") || "—"}
                      </td>
                      <td className="px-md py-3">
                        <RoleSelect
                          columnName={column.name}
                          value={choice}
                          tone={invalid ? "invalid" : flagged ? "review" : "default"}
                          onChange={(role) => onRoleChange(column.name, role)}
                        />
                      </td>
                      <td className="px-md py-3">
                        {column.detectedRole || column.candidateFor.length > 0 ? (
                          <ConfidenceBar value={column.confidence * 100} />
                        ) : (
                          <span className="text-label-md text-on-surface-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
}
