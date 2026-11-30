import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

import { currentSession, endSession, startSession } from "./session";

type Schemas = components["schemas"];
type DataTable = Schemas["DataTable"];
type ImportBatchSummary = Schemas["ImportBatchSummary"];
type ErrorBody = Schemas["Error"];

/** Tables and batches of "Shop mẫu" (DESIGN.md → Screens 7). */
function demoTables(): DataTable[] {
  const range = { start: "2025-11-01", end: "2026-11-15" };
  const orderColumns = (names: [string, Schemas["SemanticRole"] | null, Schemas["DataType"]][]) =>
    names.map(([name, role, dataType]) => ({ name, role, dataType, description: null }));
  return [
    {
      id: "tbl-shopee",
      name: "Shopee - Đơn hàng",
      sourceName: "Shopee",
      kind: "transaction",
      rowCount: 1842,
      dateRange: range,
      columns: orderColumns([
        ["Mã đơn hàng", "record_id", "text"],
        ["Ngày đặt hàng", "event_time", "datetime"],
        ["Tên sản phẩm", "product", "text"],
        ["Số lượng", "quantity", "integer"],
        ["Tổng giá trị đơn hàng (VND)", "amount", "money"],
        ["Trạng thái đơn hàng", "status", "text"],
        ["Ghi chú", null, "text"],
      ]),
    },
    {
      id: "tbl-tiktok",
      name: "TikTok Shop",
      sourceName: "TikTok Shop",
      kind: "transaction",
      rowCount: 1117,
      dateRange: range,
      columns: orderColumns([
        ["Order ID", "record_id", "text"],
        ["Created Time", "event_time", "datetime"],
        ["Product Name", "product", "text"],
        ["Quantity", "quantity", "integer"],
        ["Order Amount", "amount", "money"],
        ["Order Status", "status", "text"],
      ]),
    },
    {
      id: "tbl-facebook",
      name: "Facebook - Sổ bán hàng",
      sourceName: "Facebook",
      kind: "transaction",
      rowCount: 604,
      dateRange: range,
      columns: orderColumns([
        ["Mã đơn", "record_id", "text"],
        ["Ngày bán", "event_time", "date"],
        ["Sản phẩm", "product", "text"],
        ["SL", "quantity", "integer"],
        ["Thành tiền", "amount", "money"],
      ]),
    },
    {
      id: "tbl-products",
      name: "Danh mục sản phẩm",
      sourceName: "Nội bộ",
      kind: "reference",
      rowCount: 86,
      dateRange: null,
      columns: orderColumns([
        ["Tên SP", "product", "text"],
        ["Danh mục", "category", "text"],
        ["Giá nhập", "cost", "money"],
      ]),
    },
  ];
}

function demoBatches(): ImportBatchSummary[] {
  return [
    {
      id: "batch-pos",
      status: "needs_confirmation",
      createdAt: "2026-11-30T10:05:00+07:00",
      fileNames: ["DanhSachHoaDon.xlsx", "DanhSachHoaDonChiTiet_1.xlsx", "SoQuy.xlsx"],
    },
    {
      id: "batch-demo",
      status: "needs_confirmation",
      createdAt: "2026-11-15T09:40:00+07:00",
      fileNames: ["don-hang-shopee-T10.xlsx", "tiktok-orders.csv"],
    },
    {
      id: "batch-failed",
      status: "failed",
      createdAt: "2026-11-14T17:12:00+07:00",
      fileNames: ["backup.sql"],
    },
    {
      id: "batch-1",
      status: "completed",
      createdAt: "2026-11-02T08:05:00+07:00",
      fileNames: ["so-ban-hang-facebook.xlsx", "danh-muc-san-pham.csv"],
    },
  ];
}

let tables = demoTables();
let batches = demoBatches();

export function resetDataMocks(): void {
  tables = demoTables();
  batches = demoBatches();
}

/** A new (empty) workspace has no tables or batches. */
function workspaceEmpty(): boolean {
  return currentSession()?.workspace.isEmpty ?? false;
}

const error = (status: number, body: ErrorBody) => HttpResponse.json(body, { status });

/** Manage data endpoints (F06). */
export const dataHandlers = [
  http.get("*/api/v1/tables", () => HttpResponse.json(workspaceEmpty() ? [] : tables)),

  http.get("*/api/v1/tables/:tableId/rows", ({ params, request }) => {
    const table = tables.find((item) => item.id === params.tableId);
    if (!table) return error(404, { code: "NOT_FOUND", message: "Không tìm thấy" });
    const limit = Math.min(50, Number(new URL(request.url).searchParams.get("limit") ?? 50));
    const formatOf = (dataType: Schemas["DataType"]): Schemas["ColumnSpec"]["format"] =>
      dataType === "money"
        ? "money"
        : dataType === "integer" || dataType === "decimal"
          ? "number"
          : dataType === "date" || dataType === "datetime"
            ? dataType
            : "text";
    const rows = Array.from({ length: Math.min(limit, table.rowCount) }, (_, index) =>
      Object.fromEntries(
        table.columns.map((column, columnIndex) => {
          const value =
            column.dataType === "money"
              ? 120_000 + ((index * 37_000 + columnIndex) % 400_000)
              : column.dataType === "integer"
                ? 1 + (index % 3)
                : column.dataType === "datetime"
                  ? `2026-10-${String((index % 28) + 1).padStart(2, "0")}T10:${String(index % 60).padStart(2, "0")}:00+07:00`
                  : column.dataType === "date"
                    ? `2026-10-${String((index % 28) + 1).padStart(2, "0")}`
                    : `${column.name} ${index + 1}`;
          return [`c${columnIndex}`, value];
        }),
      ),
    );
    return HttpResponse.json({
      columns: table.columns.map((column, columnIndex) => ({
        key: `c${columnIndex}`,
        label: column.name,
        format: formatOf(column.dataType),
      })),
      rows,
    });
  }),

  http.get("*/api/v1/imports", () => HttpResponse.json(workspaceEmpty() ? [] : batches)),

  http.delete("*/api/v1/imports/:batchId", ({ params }) => {
    if (!batches.some((item) => item.id === params.batchId)) {
      return error(404, { code: "NOT_FOUND", message: "Không tìm thấy" });
    }
    batches = batches.filter((item) => item.id !== params.batchId);
    return new HttpResponse(null, { status: 204 });
  }),

  http.delete("*/api/v1/workspace", async ({ request }) => {
    const me = currentSession();
    if (!me) return error(401, { code: "UNAUTHORIZED", message: "Phiên đăng nhập đã hết hạn" });
    const body = (await request.json().catch(() => ({}))) as { confirmName?: unknown };
    if (body.confirmName !== me.workspace.name) {
      return error(400, { code: "CONFIRM_NAME_MISMATCH", message: "Tên workspace không khớp" });
    }
    // Owner: recreated empty. Demo: signed out (contracts → DELETE /workspace).
    if (me.user.role === "demo") endSession();
    else startSession({ ...me, workspace: { ...me.workspace, isEmpty: true } });
    return new HttpResponse(null, { status: 204 });
  }),
];
