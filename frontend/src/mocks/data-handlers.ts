import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

import { currentSession, endSession, startSession } from "./session";

type Schemas = components["schemas"];
type DataTable = Schemas["DataTable"];
type ImportBatchSummary = Schemas["ImportBatchSummary"];
type ErrorBody = Schemas["Error"];

/** Tables and batches of "Shop mẫu" (DESIGN.md → Screens 7). */
function demoTables(): DataTable[] {
  const range = { start: "2025-02-01", end: "2026-09-14" };
  const columns = (names: [string, Schemas["SemanticRole"] | null, Schemas["DataType"]][]) =>
    names.map(([name, role, dataType]) => ({ name, role, dataType, description: null }));
  return [
    {
      id: "tbl-pos-orders",
      name: "Cửa hàng - DanhSachHoaDon",
      sourceName: "Cửa hàng",
      kind: "transaction",
      rowCount: 78_847,
      dateRange: range,
      columns: columns([
        ["Mã hóa đơn", "record_id", "text"],
        ["Thời gian", "event_time", "datetime"],
        ["Mã KH", "customer", "text"],
        ["Tổng sau giảm giá", "amount", "money"],
        ["Trạng thái", "status", "text"],
        ["Ghi chú", null, "text"],
      ]),
    },
    {
      id: "tbl-pos-lines",
      name: "Cửa hàng - DanhSachHoaDonChiTiet",
      sourceName: "Cửa hàng",
      kind: "transaction",
      rowCount: 126_186,
      dateRange: range,
      columns: columns([
        ["Mã hóa đơn", "record_id", "text"],
        ["Tên hàng", "product", "text"],
        ["Số lượng", "quantity", "integer"],
        ["Thành tiền", "amount", "money"],
        ["Giá vốn", "cost", "money"],
      ]),
    },
    {
      id: "tbl-online",
      name: "Giao hàng online - don-hang-online",
      sourceName: "Giao hàng online",
      kind: "transaction",
      rowCount: 4994,
      dateRange: { start: "2026-03-15", end: "2026-09-14" },
      columns: columns([
        ["Mã đơn", "record_id", "text"],
        ["Ngày giờ", "event_time", "datetime"],
        ["Kênh", "channel", "text"],
        ["Món", "product", "text"],
        ["Số lượng", "quantity", "integer"],
        ["Thành tiền", "amount", "money"],
        ["Trạng thái", "status", "text"],
      ]),
    },
    {
      id: "tbl-pos-products",
      name: "Cửa hàng - DanhSachSanPham",
      sourceName: "Cửa hàng",
      kind: "reference",
      rowCount: 50,
      dateRange: null,
      columns: columns([
        ["Mã hàng", null, "text"],
        ["Tên hàng", "product", "text"],
        ["Nhóm hàng(3 Cấp)", "category", "text"],
        ["Giá bán", "unit_price", "money"],
        ["Giá vốn", "cost", "money"],
      ]),
    },
    {
      id: "tbl-pos-cashbook",
      name: "Cửa hàng - SoQuy",
      sourceName: "Cửa hàng",
      kind: "reference",
      rowCount: 78_673,
      dateRange: range,
      columns: columns([
        ["Mã phiếu", null, "text"],
        ["Thời gian", null, "datetime"],
        ["Mã hóa đơn", null, "text"],
        ["Phương thức thanh toán", null, "text"],
        ["Giá trị", null, "money"],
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
      createdAt: "2026-09-15T09:12:00+07:00",
      fileNames: ["DanhSachHoaDon.xlsx", "DanhSachHoaDonChiTiet_1.xlsx"],
    },
    {
      id: "batch-failed",
      status: "failed",
      createdAt: "2026-09-14T17:12:00+07:00",
      fileNames: ["backup.sql"],
    },
    {
      id: "batch-1",
      status: "completed",
      createdAt: "2026-09-14T08:05:00+07:00",
      fileNames: ["don-hang-online.csv", "DanhSachSanPham.xlsx"],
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
              ? 29_000 + ((index * 17_000 + columnIndex) % 120_000)
              : column.dataType === "integer"
                ? 1 + (index % 3)
                : column.dataType === "datetime"
                  ? `2026-08-${String((index % 28) + 1).padStart(2, "0")}T10:${String(index % 60).padStart(2, "0")}:00+07:00`
                  : column.dataType === "date"
                    ? `2026-08-${String((index % 28) + 1).padStart(2, "0")}`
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
