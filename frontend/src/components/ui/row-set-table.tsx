import type { components } from "@shopilot/api-types";

import { formatCell, isNumericFormat } from "@/lib/format-cell";

import { DataTable, type DataTableColumn } from "./data-table";

type RowSet = components["schemas"]["RowSet"];
type Row = RowSet["rows"][number] & { __index: number };

/** A `RowSet` from the API as a table, each column formatted per its `ColumnSpec.format`. */
export function RowSetTable({ rowSet, caption }: { rowSet: RowSet; caption?: string }) {
  const columns: DataTableColumn<Row>[] = rowSet.columns.map((column) => ({
    key: column.key,
    header: column.label,
    align: isNumericFormat(column.format) ? "right" : "left",
    cell: (row) => formatCell(row[column.key], column.format),
  }));
  const rows = rowSet.rows.map((row, index) => ({ ...row, __index: index }));
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => String(row.__index)}
      caption={caption}
    />
  );
}
