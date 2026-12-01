import type * as React from "react";

import { cn } from "@/lib/utils";

export type DataTableColumn<Row> = {
  key: string;
  header: string;
  /** Numbers are right-aligned with tabular figures. */
  align?: "left" | "right";
  cell: (row: Row) => React.ReactNode;
  className?: string;
};

type DataTableProps<Row> = {
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  caption?: string;
  onRowClick?: (row: Row) => void;
  /** Shown in place of rows when `rows` is empty. */
  empty?: React.ReactNode;
  className?: string;
};

/** DESIGN.md → table-header + table-row; scrolls horizontally inside its container. */
export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  caption,
  onRowClick,
  empty,
  className,
}: DataTableProps<Row>) {
  return (
    <div className={cn("overflow-x-auto rounded-md border border-outline bg-surface", className)}>
      <table className="w-full border-collapse text-left">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr className="border-b border-outline bg-surface-muted">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  "px-md py-2.5 text-label-md whitespace-nowrap text-on-surface-muted",
                  column.align === "right" && "text-right",
                  column.className,
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        {/* Rows fade in one after another when they first appear (globals.css → .enter-rows). */}
        <tbody className="enter-rows divide-y divide-outline">
          {rows.length === 0 && empty ? (
            <tr>
              <td colSpan={columns.length} className="px-md py-lg">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  "h-12 bg-surface transition-colors hover:bg-surface-muted",
                  onRowClick && "cursor-pointer",
                )}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      "px-md py-3 text-body-md text-on-surface",
                      column.align === "right" && "text-right whitespace-nowrap tabular-nums",
                      column.className,
                    )}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
