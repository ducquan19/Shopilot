import type { components } from "@shopilot/api-types";

import { formatDate, formatDateTime, formatMoney, formatNumber, formatPercent } from "./format";

export type CellFormat = components["schemas"]["ColumnSpec"]["format"];
type CellValue = string | number | boolean | null | undefined;

/** A result cell in the format the contract declares for its column (`ColumnSpec.format`). */
export function formatCell(value: CellValue, format: CellFormat): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  switch (format) {
    case "money":
      return typeof value === "number" ? formatMoney(value) : value;
    case "number":
      return typeof value === "number" ? formatNumber(value) : value;
    case "percent":
      return typeof value === "number" ? formatPercent(value) : value;
    case "date":
      return typeof value === "string" ? formatDate(value) : String(value);
    case "datetime":
      return typeof value === "string" ? formatDateTime(value) : String(value);
    case "text":
      return String(value);
  }
}

export function isNumericFormat(format: CellFormat): boolean {
  return format === "money" || format === "number" || format === "percent";
}
