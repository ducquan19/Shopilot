import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

import { currentSession } from "./session";

type Schemas = components["schemas"];
type DataQuestion = Schemas["DataQuestion"];
type DataQuestionType = Schemas["DataQuestionType"];
type DataQuestionOption = Schemas["DataQuestionOption"];
type WorkspaceRule = Schemas["WorkspaceRule"];
type ErrorBody = Schemas["Error"];

/** Option labels from `specs/domains.md` §4.1. */
export const RULE_OPTIONS: Record<DataQuestionType, DataQuestionOption[]> = {
  order_amount_gap: [
    { value: "exclude", label: "Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu" },
    { value: "include", label: "Thu nhập của cửa hàng (phụ thu), tính vào doanh thu" },
  ],
  unknown_status: [
    { value: "completed", label: "Hoàn thành" },
    { value: "cancelled", label: "Đã hủy" },
    { value: "returned", label: "Trả hàng" },
    { value: "pending", label: "Đang chờ" },
  ],
  table_purpose: [
    { value: "sales", label: "Đơn bán hàng" },
    {
      value: "not_sales",
      label: "Không phải đơn bán hàng (nhập hàng, trả hàng, thu chi, tồn kho…)",
    },
  ],
  duplicate_rows: [
    { value: "drop", label: "Bị trùng, chỉ giữ một dòng" },
    { value: "keep", label: "Là các lần bán riêng, giữ tất cả" },
  ],
  date_order: [
    { value: "dmy", label: "Ngày trước, tháng sau (31/01)" },
    { value: "mdy", label: "Tháng trước, ngày sau (01/31)" },
  ],
  unparsed_values: [
    { value: "blank", label: "Để trống các ô này, vẫn giữ dòng" },
    { value: "drop_rows", label: "Bỏ các dòng có ô này" },
  ],
};

/** Rules acting on the views take effect at once; the others at the next import (§4.1). */
const APPLIES_TO: Record<DataQuestionType, WorkspaceRule["appliesTo"]> = {
  order_amount_gap: "immediately",
  table_purpose: "immediately",
  unknown_status: "next_import",
  duplicate_rows: "next_import",
  date_order: "next_import",
  unparsed_values: "next_import",
};

/** A data question together with the rule subject its answer creates (mock of `rules/templates.py`). */
export type MockQuestion = { question: DataQuestion; subject: string; fileName: string };

function tablePurpose(id: string, table: string, rows: number, examples: DataQuestion["examples"]) {
  return {
    question: {
      id,
      type: "table_purpose",
      prompt: `Bảng ${table} có ngày và số tiền. Đây có phải là đơn bán hàng không?`,
      stagedTableIds: [`st-${table}`],
      column: null,
      value: null,
      affectedRows: rows,
      examples,
      options: RULE_OPTIONS.table_purpose,
    },
    subject: `Bảng ${table}`,
    fileName: `${table}.xlsx`,
  } satisfies MockQuestion;
}

const money = (key: string, label: string) => ({ key, label, format: "money" as const });
const text = (key: string, label: string) => ({ key, label, format: "text" as const });
const datetime = (key: string, label: string) => ({ key, label, format: "datetime" as const });
const number = (key: string, label: string) => ({ key, label, format: "number" as const });

/** The 6 questions the sample POS files raise (SHP-033 acceptance criteria, docs/sample-data.md). */
export function samplePosQuestions(): MockQuestion[] {
  return [
    {
      question: {
        id: "q-gap-15000",
        type: "order_amount_gap",
        prompt: "7.947 đơn có thêm 15.000đ không thuộc món nào. Khoản này là gì?",
        stagedTableIds: ["st-DanhSachHoaDon", "st-DanhSachHoaDonChiTiet"],
        column: "Tổng sau giảm giá",
        value: "15000",
        affectedRows: 7947,
        examples: {
          columns: [
            text("id", "Mã hóa đơn"),
            datetime("time", "Thời gian"),
            money("total", "Tổng sau giảm giá"),
            money("lines", "Tổng tiền món"),
          ],
          rows: [
            { id: "HD012045", time: "2026-03-02T11:24:00+07:00", total: 105_000, lines: 90_000 },
            { id: "HD012051", time: "2026-03-02T12:03:00+07:00", total: 140_000, lines: 125_000 },
            { id: "HD012077", time: "2026-03-02T18:40:00+07:00", total: 65_000, lines: 50_000 },
            { id: "HD012102", time: "2026-03-03T10:15:00+07:00", total: 195_000, lines: 180_000 },
            { id: "HD012118", time: "2026-03-03T19:52:00+07:00", total: 85_000, lines: 70_000 },
          ],
        },
        options: RULE_OPTIONS.order_amount_gap,
      },
      subject: "Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon)",
      fileName: "DanhSachHoaDon.xlsx",
    },
    {
      question: {
        id: "q-dup-lines",
        type: "duplicate_rows",
        prompt: "Bảng DanhSachHoaDonChiTiet có 214 dòng giống hệt nhau. Các dòng này là gì?",
        stagedTableIds: ["st-DanhSachHoaDonChiTiet"],
        column: null,
        value: null,
        affectedRows: 214,
        examples: {
          columns: [
            text("id", "Mã hóa đơn"),
            text("product", "Tên hàng"),
            number("qty", "Số lượng"),
            money("amount", "Thành tiền"),
          ],
          rows: [
            { id: "HD003318", product: "Trà sữa trân châu (L)", qty: 1, amount: 45_000 },
            { id: "HD003318", product: "Trà sữa trân châu (L)", qty: 1, amount: 45_000 },
            { id: "HD007702", product: "Bánh mì que pate", qty: 2, amount: 30_000 },
            { id: "HD007702", product: "Bánh mì que pate", qty: 2, amount: 30_000 },
          ],
        },
        options: RULE_OPTIONS.duplicate_rows,
      },
      subject: "Dòng giống hệt nhau trong DanhSachHoaDonChiTiet",
      fileName: "DanhSachHoaDonChiTiet_1.xlsx",
    },
    tablePurpose("q-purpose-soquy", "SoQuy", 78_673, {
      columns: [
        text("id", "Mã phiếu"),
        datetime("time", "Thời gian"),
        text("kind", "Loại thu chi"),
        money("amount", "Giá trị"),
      ],
      rows: [
        {
          id: "TT000412",
          time: "2026-03-02T11:24:00+07:00",
          kind: "Thu tiền khách trả",
          amount: 105_000,
        },
        {
          id: "PC000038",
          time: "2026-03-02T16:00:00+07:00",
          kind: "Chi tiền trả NCC",
          amount: -2_400_000,
        },
      ],
    }),
    tablePurpose("q-purpose-nhaphang", "DanhSachNhapHang", 96, {
      columns: [
        text("id", "Mã nhập hàng"),
        datetime("time", "Thời gian"),
        text("supplier", "Nhà cung cấp"),
        money("amount", "Cần trả NCC"),
      ],
      rows: [
        {
          id: "PN000021",
          time: "2026-03-01T08:30:00+07:00",
          supplier: "Trà Phúc Long Sỉ",
          amount: 2_400_000,
        },
      ],
    }),
    tablePurpose("q-purpose-ctnhaphang", "DanhSachChiTietNhapHang", 412, {
      columns: [
        text("id", "Mã nhập hàng"),
        text("product", "Tên hàng"),
        number("qty", "Số lượng"),
        money("amount", "Thành tiền"),
      ],
      rows: [
        { id: "PN000021", product: "Trân châu đen 1kg", qty: 20, amount: 900_000 },
        { id: "PN000021", product: "Sữa đặc 1,284kg", qty: 12, amount: 1_500_000 },
      ],
    }),
    tablePurpose("q-purpose-tonkho", "BaoCaoTonKho", 50, {
      columns: [
        text("product", "Tên hàng"),
        datetime("time", "Thời gian"),
        number("stock", "Tồn cuối kỳ"),
        money("value", "Giá trị cuối kỳ"),
      ],
      rows: [
        {
          product: "Trân châu đen 1kg",
          time: "2026-09-14T00:00:00+07:00",
          stock: 14,
          value: 630_000,
        },
      ],
    }),
  ];
}

/** Asked in a second round when the user gives "Ghi chú" the status role (F04, new questions). */
export function statusQuestion(): MockQuestion {
  return {
    question: {
      id: "q-status-giao-gap",
      type: "unknown_status",
      prompt: "Trạng thái “Giao gấp” trong cột Ghi chú chưa rõ nghĩa. Đơn có trạng thái này là gì?",
      stagedTableIds: ["st-DanhSachHoaDon"],
      column: "Ghi chú",
      value: "Giao gấp",
      affectedRows: 38,
      examples: {
        columns: [text("id", "Mã hóa đơn"), text("note", "Ghi chú")],
        rows: [
          { id: "HD020011", note: "Giao gấp" },
          { id: "HD020342", note: "Giao gấp" },
        ],
      },
      options: RULE_OPTIONS.unknown_status,
    },
    subject: 'Trạng thái "Giao gấp"',
    fileName: "DanhSachHoaDon.xlsx",
  };
}

/** "Shop mẫu" comes with its rules already answered (§4.1, F02). */
function demoRules(): WorkspaceRule[] {
  const at = "2026-11-02T08:05:00+07:00";
  const answers: Record<string, string> = {
    "q-gap-15000": "exclude",
    "q-dup-lines": "drop",
  };
  return samplePosQuestions().map(({ question, subject }, index) => ({
    id: `rule-${index + 1}`,
    type: question.type,
    subject,
    option: answers[question.id] ?? "not_sales",
    options: question.options,
    appliesTo: APPLIES_TO[question.type],
    createdAt: at,
    updatedAt: null,
    sourceFileName: null,
  }));
}

let rules = demoRules();
let nextId = 100;

export function resetRulesMocks(): void {
  rules = demoRules();
  nextId = 100;
}

/** Stores one answer as a rule; one rule per subject (mock of the (`type`, `key`) uniqueness). */
export function saveRule(asked: MockQuestion, option: string): void {
  const now = new Date().toISOString();
  const existing = rules.find((rule) => rule.subject === asked.subject);
  const rule: WorkspaceRule = {
    id: existing?.id ?? `rule-${nextId++}`,
    type: asked.question.type,
    subject: asked.subject,
    option,
    options: asked.question.options,
    appliesTo: APPLIES_TO[asked.question.type],
    createdAt: now,
    updatedAt: null,
    sourceFileName: asked.fileName,
  };
  rules = [rule, ...rules.filter((item) => item.id !== rule.id)];
}

const error = (status: number, body: ErrorBody) => HttpResponse.json(body, { status });
const notFound = () => error(404, { code: "NOT_FOUND", message: "Không tìm thấy" });

/** Workspace rulebook endpoints (F06, `specs/domains.md` §4.1). */
export const rulesHandlers = [
  http.get("*/api/v1/rules", () =>
    HttpResponse.json(currentSession()?.workspace.isEmpty ? [] : rules),
  ),

  http.patch("*/api/v1/rules/:ruleId", async ({ params, request }) => {
    const rule = rules.find((item) => item.id === params.ruleId);
    if (!rule) return notFound();
    const body = (await request.json().catch(() => ({}))) as { option?: unknown };
    if (!rule.options.some((option) => option.value === body.option)) {
      return error(400, { code: "INVALID_ANSWER", message: "Lựa chọn không hợp lệ" });
    }
    const updated: WorkspaceRule = {
      ...rule,
      option: String(body.option),
      updatedAt: new Date().toISOString(),
    };
    rules = rules.map((item) => (item.id === rule.id ? updated : item));
    return HttpResponse.json(updated);
  }),

  http.delete("*/api/v1/rules/:ruleId", ({ params }) => {
    if (!rules.some((item) => item.id === params.ruleId)) return notFound();
    rules = rules.filter((item) => item.id !== params.ruleId);
    return new HttpResponse(null, { status: 204 });
  }),
];
