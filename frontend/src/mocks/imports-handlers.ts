import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

import { type MockQuestion, samplePosQuestions, saveRule, statusQuestion } from "./rules-handlers";

type Schemas = components["schemas"];
type ImportBatch = Schemas["ImportBatch"];
type ProductGroup = Schemas["ProductGroup"];
type ErrorBody = Schemas["Error"];

/** Sample batch from DESIGN.md → Screens 6, available at /data/imports/batch-demo. */
export const DEMO_BATCH_ID = "batch-demo";

function demoBatch(): ImportBatch {
  return {
    id: DEMO_BATCH_ID,
    status: "needs_confirmation",
    createdAt: "2026-11-15T09:12:00+07:00",
    fileNames: ["don-hang-shopee-T10.xlsx", "tiktok-orders.csv"],
    files: [
      {
        fileName: "don-hang-shopee-T10.xlsx",
        sourceName: "Shopee",
        sizeBytes: 4_404_019,
        status: "accepted",
      },
      {
        fileName: "tiktok-orders.csv",
        sourceName: "TikTok Shop",
        sizeBytes: 2_936_013,
        status: "accepted",
      },
    ],
    tables: [
      {
        stagedTableId: "st-shopee",
        fileName: "don-hang-shopee-T10.xlsx",
        sheetName: "Orders",
        name: "Shopee - Đơn hàng",
        kind: "transaction",
        appendToTableId: null,
        mappingReused: false,
        requiresConfirmation: true,
        warnings: [],
        columns: [
          {
            name: "Mã đơn hàng",
            dataType: "text",
            samples: ["SP261015001", "SP261015002"],
            detectedRole: "record_id",
            confidence: 0.98,
            candidateFor: [],
          },
          {
            name: "Ngày đặt hàng",
            dataType: "datetime",
            samples: ["15/10/2026 14:22", "15/10/2026 15:03"],
            detectedRole: "event_time",
            confidence: 0.97,
            candidateFor: [],
          },
          {
            name: "Tên sản phẩm",
            dataType: "text",
            samples: ["Áo khoác dù nam chống nước - Đen - XL"],
            detectedRole: "product",
            confidence: 0.95,
            candidateFor: [],
          },
          {
            name: "Số lượng",
            dataType: "integer",
            samples: [1, 2],
            detectedRole: "quantity",
            confidence: 0.96,
            candidateFor: [],
          },
          {
            name: "Tổng giá trị đơn hàng (VND)",
            dataType: "money",
            samples: [398_000, 259_000],
            detectedRole: "amount",
            confidence: 0.62,
            candidateFor: [],
          },
          {
            name: "Tổng số tiền người mua thanh toán",
            dataType: "money",
            samples: [378_000, 249_000],
            detectedRole: null,
            confidence: 0.58,
            candidateFor: ["amount"],
          },
          {
            name: "Trạng thái đơn hàng",
            dataType: "text",
            samples: ["Hoàn thành", "Đã hủy"],
            detectedRole: "status",
            confidence: 0.93,
            candidateFor: [],
          },
          {
            name: "Ghi chú",
            dataType: "text",
            samples: ["Giao giờ hành chính"],
            detectedRole: null,
            confidence: 0,
            candidateFor: [],
          },
        ],
      },
      {
        stagedTableId: "st-tiktok",
        fileName: "tiktok-orders.csv",
        sheetName: null,
        name: "TikTok Shop",
        kind: "transaction",
        appendToTableId: "tbl-tiktok",
        mappingReused: true,
        requiresConfirmation: false,
        warnings: [],
        columns: [
          {
            name: "Order ID",
            dataType: "text",
            samples: ["5781234567"],
            detectedRole: "record_id",
            confidence: 1,
            candidateFor: [],
          },
          {
            name: "Created Time",
            dataType: "datetime",
            samples: ["2026-10-15 10:21"],
            detectedRole: "event_time",
            confidence: 1,
            candidateFor: [],
          },
          {
            name: "Product Name",
            dataType: "text",
            samples: ["AO KHOAC DU NAM DEN size XL"],
            detectedRole: "product",
            confidence: 1,
            candidateFor: [],
          },
          {
            name: "Quantity",
            dataType: "integer",
            samples: [1],
            detectedRole: "quantity",
            confidence: 1,
            candidateFor: [],
          },
          {
            name: "Order Amount",
            dataType: "money",
            samples: [389_000],
            detectedRole: "amount",
            confidence: 1,
            candidateFor: [],
          },
        ],
      },
    ],
    questions: [],
    report: null,
    error: null,
  };
}

function demoReport(): NonNullable<ImportBatch["report"]> {
  return {
    tables: [
      {
        tableId: "tbl-shopee",
        tableName: "Shopee - Đơn hàng",
        rowsAdded: 1842,
        rowsOverwritten: 0,
        rowsSkipped: 3,
        skipReasons: [{ reason: "thiếu ngày đặt hàng", count: 3 }],
        dateRange: { start: "2025-11-01", end: "2026-11-15" },
        unmappedStatusValues: [],
      },
      {
        tableId: "tbl-tiktok",
        tableName: "TikTok Shop",
        rowsAdded: 1045,
        rowsOverwritten: 72,
        rowsSkipped: 0,
        skipReasons: [],
        dateRange: { start: "2025-11-01", end: "2026-11-15" },
        unmappedStatusValues: [],
      },
    ],
    productGroupSuggestions: 3,
  };
}

function demoGroups(): ProductGroup[] {
  return [
    {
      id: "pg-0",
      status: "confirmed",
      displayName: "Váy hoa nhí",
      confidence: 0.97,
      members: [
        { id: "m-0a", name: "Váy hoa nhí cổ vuông", sourceName: "Shopee", tableId: "tbl-shopee" },
        {
          id: "m-0b",
          name: "VAY HOA NHI CO VUONG",
          sourceName: "TikTok Shop",
          tableId: "tbl-tiktok",
        },
        { id: "m-0c", name: "váy hoa nhí", sourceName: "Facebook", tableId: "tbl-facebook" },
      ],
    },
    {
      id: "pg-1",
      status: "suggested",
      displayName: "Áo khoác dù đen XL",
      confidence: 0.94,
      members: [
        {
          id: "m-1",
          name: "Áo khoác dù nam chống nước - Đen - XL",
          sourceName: "Shopee",
          tableId: "tbl-shopee",
        },
        {
          id: "m-2",
          name: "AO KHOAC DU NAM DEN size XL",
          sourceName: "TikTok Shop",
          tableId: "tbl-tiktok",
        },
        { id: "m-3", name: "áo dù đen XL", sourceName: "Facebook", tableId: "tbl-facebook" },
      ],
    },
    {
      id: "pg-2",
      status: "suggested",
      displayName: "Áo thun basic cotton Trắng M",
      confidence: 0.91,
      members: [
        {
          id: "m-4",
          name: "Áo thun basic cotton 100% - Trắng - M",
          sourceName: "Shopee",
          tableId: "tbl-shopee",
        },
        {
          id: "m-5",
          name: "Ao thun cotton trang size M",
          sourceName: "TikTok Shop",
          tableId: "tbl-tiktok",
        },
      ],
    },
    {
      id: "pg-3",
      status: "suggested",
      displayName: "Quần jean ống suông",
      confidence: 0.86,
      members: [
        {
          id: "m-6",
          name: "Quần jean ống suông xanh nhạt",
          sourceName: "Shopee",
          tableId: "tbl-shopee",
        },
        {
          id: "m-7",
          name: "QUAN JEAN ONG SUONG",
          sourceName: "TikTok Shop",
          tableId: "tbl-tiktok",
        },
        { id: "m-8", name: "jean suông", sourceName: "Facebook", tableId: "tbl-facebook" },
      ],
    },
  ];
}

/** Sample POS batch with the 6 data questions (§4.1), available at /data/imports/batch-pos. */
export const POS_BATCH_ID = "batch-pos";

type Column = Schemas["StagedColumn"];
const col = (
  name: string,
  dataType: Column["dataType"],
  samples: Column["samples"],
  detectedRole: Column["detectedRole"],
): Column => ({
  name,
  dataType,
  samples,
  detectedRole,
  confidence: detectedRole ? 0.95 : 0,
  candidateFor: [],
});

function posTable(
  name: string,
  kind: Schemas["TableKind"],
  columns: Column[],
): Schemas["StagedTable"] {
  return {
    stagedTableId: `st-${name}`,
    fileName: `${name}.xlsx`,
    sheetName: null,
    name: `Cửa hàng - ${name}`,
    kind,
    appendToTableId: null,
    mappingReused: false,
    requiresConfirmation: false,
    warnings: [],
    columns,
  };
}

function posBatch(): ImportBatch {
  const files = [
    "DanhSachHoaDon.xlsx",
    "DanhSachHoaDonChiTiet_1.xlsx",
    "SoQuy.xlsx",
    "DanhSachNhapHang.xlsx",
    "DanhSachChiTietNhapHang.xlsx",
    "BaoCaoTonKho.xlsx",
  ];
  const id = (name: string) => col(name, "text", [], "record_id");
  const time = (name: string) => col(name, "datetime", ["02/03/2026 11:24"], "event_time");
  const money = (name: string, role: Column["detectedRole"] = "amount") =>
    col(name, "money", [105_000], role);
  return {
    id: POS_BATCH_ID,
    status: "needs_confirmation",
    createdAt: "2026-11-30T10:05:00+07:00",
    fileNames: files,
    files: files.map((fileName) => ({
      fileName,
      sourceName: "Cửa hàng",
      sizeBytes: 1_048_576,
      status: "accepted",
    })),
    tables: [
      posTable("DanhSachHoaDon", "transaction", [
        id("Mã hóa đơn"),
        time("Thời gian"),
        col("Khách hàng", "text", ["Khách lẻ"], "customer"),
        money("Tổng sau giảm giá"),
        col("Trạng thái", "text", ["Hoàn thành", "Đã hủy"], "status"),
        col("Ghi chú", "text", ["Giao gấp", "Ít đá"], null),
      ]),
      posTable("DanhSachHoaDonChiTiet", "transaction", [
        id("Mã hóa đơn"),
        col("Tên hàng", "text", ["Trà sữa trân châu (L)"], "product"),
        col("Số lượng", "integer", [1, 2], "quantity"),
        money("Thành tiền"),
      ]),
      posTable("SoQuy", "reference", [id("Mã phiếu"), time("Thời gian"), money("Giá trị", null)]),
      posTable("DanhSachNhapHang", "reference", [
        id("Mã nhập hàng"),
        time("Thời gian"),
        money("Cần trả NCC", null),
      ]),
      posTable("DanhSachChiTietNhapHang", "reference", [
        id("Mã nhập hàng"),
        col("Tên hàng", "text", ["Trân châu đen 1kg"], "product"),
        money("Thành tiền", null),
      ]),
      posTable("BaoCaoTonKho", "reference", [
        col("Tên hàng", "text", ["Trân châu đen 1kg"], "product"),
        money("Giá trị cuối kỳ", null),
      ]),
    ],
    questions: samplePosQuestions().map((asked) => asked.question),
    report: null,
    error: null,
  };
}

function posReport(): NonNullable<ImportBatch["report"]> {
  const range = { start: "2025-11-01", end: "2026-11-15" };
  return {
    tables: [
      {
        tableId: "tbl-pos-orders",
        tableName: "Cửa hàng - DanhSachHoaDon",
        rowsAdded: 78_847,
        rowsOverwritten: 0,
        rowsSkipped: 0,
        skipReasons: [],
        dateRange: range,
        unmappedStatusValues: [],
      },
      {
        tableId: "tbl-pos-lines",
        tableName: "Cửa hàng - DanhSachHoaDonChiTiet",
        rowsAdded: 126_186,
        rowsOverwritten: 0,
        rowsSkipped: 0,
        skipReasons: [],
        dateRange: range,
        unmappedStatusValues: [],
      },
    ],
    productGroupSuggestions: 3,
  };
}

let batches: Record<string, ImportBatch> = {};
/** Questions each batch has asked so far, with the rule subject each answer creates. */
let asked: Record<string, MockQuestion[]> = {};
let groups = demoGroups();

export function resetImportMocks(): void {
  batches = { [DEMO_BATCH_ID]: demoBatch(), [POS_BATCH_ID]: posBatch() };
  asked = { [DEMO_BATCH_ID]: [], [POS_BATCH_ID]: samplePosQuestions() };
  groups = demoGroups();
}
resetImportMocks();

/** Sample POS file names (data/sample) start the POS batch; any other upload the demo batch. */
const POS_FILE = /^(DanhSach|SoQuy|BaoCaoTonKho)/i;

const ALLOWED = /\.(xlsx|xls|csv|sql)$/i;
const MAX_BYTES = 20 * 1024 * 1024;

/** Server-side checks the browser cannot do (domains §4); a file named "*backup*.sql" is refused. */
function checkFile(file: File): string | null {
  if (!ALLOWED.test(file.name)) return "Chỉ hỗ trợ file .xlsx, .xls, .csv, .sql";
  if (file.size > MAX_BYTES) return "File lớn hơn 20 MB";
  if (/backup.*\.sql$/i.test(file.name)) return "File SQL chỉ được chứa CREATE TABLE và INSERT";
  return null;
}

/**
 * Uploaded files start a new run of the demo batch: accepted files replace its file list and the
 * batch goes through processing → needs_confirmation on the next poll.
 */
function uploadedBatch(base: ImportBatch, files: File[], sourceNames: string[]): ImportBatch {
  const results: ImportBatch["files"] = files.map((file, index) => {
    const error = checkFile(file);
    const fallback = file.name.replace(/\.[^.]+$/, "");
    return {
      fileName: file.name,
      sourceName: sourceNames[index]?.trim() || fallback,
      sizeBytes: file.size,
      status: error ? "rejected" : "accepted",
      error,
    };
  });
  const accepted = results.filter((file) => file.status === "accepted");
  return {
    ...base,
    status: accepted.length === 0 ? "failed" : "processing",
    createdAt: new Date().toISOString(),
    fileNames: results.map((file) => file.fileName),
    files: results,
    tables: [],
    questions: [],
    error: accepted.length === 0 ? "Không có file nào đọc được" : null,
  };
}

const notFound = () =>
  HttpResponse.json<ErrorBody>({ code: "NOT_FOUND", message: "Không tìm thấy" }, { status: 404 });

/** Data endpoints for imports (F03/F04) and product groups (F05). */
export const importsHandlers = [
  http.post("*/api/v1/imports", async ({ request }) => {
    const form = await request.formData();
    const files = form.getAll("files").filter((value): value is File => value instanceof File);
    const names = form.getAll("sourceNames").map(String);
    if (files.length === 0) {
      return HttpResponse.json<ErrorBody>(
        { code: "NO_FILES", message: "Chưa chọn file nào" },
        { status: 400 },
      );
    }
    if (files.length > 10) {
      return HttpResponse.json<ErrorBody>(
        { code: "TOO_MANY_FILES", message: "Tối đa 10 file mỗi lần" },
        { status: 400 },
      );
    }
    const pos = files.some((file) => POS_FILE.test(file.name));
    const id = pos ? POS_BATCH_ID : DEMO_BATCH_ID;
    const fresh = pos ? posBatch() : demoBatch();
    // Tables and questions appear once reading finishes (next poll).
    asked[id] = [];
    batches[id] = uploadedBatch(fresh, files, names);
    return HttpResponse.json(batches[id], { status: 202 });
  }),

  http.get("*/api/v1/imports/:batchId", ({ params }) => {
    const id = String(params.batchId);
    const batch = batches[id];
    if (!batch) return notFound();
    // Reading finishes on the next poll: the tables (and data questions) wait for confirmation.
    if (batch.status === "processing") {
      const pos = id === POS_BATCH_ID;
      asked[id] = pos ? samplePosQuestions() : [];
      batches[id] = {
        ...batch,
        status: "needs_confirmation",
        tables: (pos ? posBatch() : demoBatch()).tables,
        questions: (asked[id] ?? []).map((item) => item.question),
      };
    }
    // Committing finishes on the next poll.
    if (batch.status === "committing") {
      batches[id] = {
        ...batch,
        status: "completed",
        report: id === POS_BATCH_ID ? posReport() : demoReport(),
      };
    }
    return HttpResponse.json(batch);
  }),

  http.post("*/api/v1/imports/:batchId/confirm", async ({ params, request }) => {
    const id = String(params.batchId);
    const batch = batches[id];
    if (!batch) return notFound();
    if (batch.status !== "needs_confirmation") {
      return HttpResponse.json<ErrorBody>(
        { code: "INVALID_BATCH_STATUS", message: "Lần nhập này không chờ xác nhận" },
        { status: 409 },
      );
    }
    const body = (await request.json()) as Schemas["ConfirmImportRequest"];
    for (const table of body.tables) {
      const roles = table.columns.map((column) => column.role).filter((role) => role !== null);
      if (new Set(roles).size !== roles.length) {
        return HttpResponse.json<ErrorBody>(
          { code: "DUPLICATE_ROLE", message: "Mỗi vai trò chỉ được gán cho một cột" },
          { status: 400 },
        );
      }
    }

    // Every question must be answered with one of its options (§4.1).
    const answers = new Map(
      (body.answers ?? []).map((answer) => [answer.questionId, answer.option]),
    );
    const questions = asked[id] ?? [];
    for (const { question } of questions) {
      const option = answers.get(question.id);
      if (option === undefined) {
        return HttpResponse.json<ErrorBody>(
          { code: "MISSING_ANSWER", message: "Hãy trả lời tất cả câu hỏi về dữ liệu" },
          { status: 400 },
        );
      }
      if (!question.options.some((item) => item.value === option)) {
        return HttpResponse.json<ErrorBody>(
          { code: "INVALID_ANSWER", message: "Câu trả lời không hợp lệ" },
          { status: 400 },
        );
      }
    }
    for (const item of questions) saveRule(item, answers.get(item.question.id) ?? "");

    // Giving "Ghi chú" the status role raises a new question; earlier answers are kept.
    const newRound =
      id === POS_BATCH_ID &&
      !questions.some((item) => item.question.type === "unknown_status") &&
      body.tables.some((table) =>
        table.columns.some((column) => column.name === "Ghi chú" && column.role === "status"),
      );
    if (newRound) {
      asked[id] = [...questions, statusQuestion()];
      batches[id] = { ...batch, questions: asked[id].map((item) => item.question) };
      return HttpResponse.json(batches[id], { status: 202 });
    }

    batches[id] = { ...batch, status: "committing" };
    return HttpResponse.json(batches[id], { status: 202 });
  }),

  http.get("*/api/v1/product-groups", ({ request }) => {
    const status = new URL(request.url).searchParams.get("status");
    return HttpResponse.json(status ? groups.filter((group) => group.status === status) : groups);
  }),

  http.post("*/api/v1/product-groups/:groupId/accept", async ({ params, request }) => {
    const group = groups.find((item) => item.id === params.groupId);
    if (!group) return notFound();
    if (group.status !== "suggested") {
      return HttpResponse.json<ErrorBody>(
        { code: "INVALID_GROUP_STATUS", message: "Nhóm này đã được xử lý" },
        { status: 409 },
      );
    }
    const body = (await request.json().catch(() => ({}))) as { excludeMemberIds?: string[] };
    const exclude = new Set(body.excludeMemberIds ?? []);
    const members = group.members.filter((member) => !exclude.has(member.id));
    const updated: ProductGroup = {
      ...group,
      members: members.length >= 2 ? members : group.members,
      status: members.length >= 2 ? "confirmed" : "rejected",
    };
    groups = groups.map((item) => (item.id === group.id ? updated : item));
    return HttpResponse.json(updated);
  }),

  http.delete("*/api/v1/product-groups/:groupId", ({ params }) => {
    const group = groups.find((item) => item.id === params.groupId && item.status === "confirmed");
    if (!group) return notFound();
    // Undone: members become separate products again (the group is no longer listed).
    groups = groups.filter((item) => item.id !== group.id);
    return new HttpResponse(null, { status: 204 });
  }),

  http.post("*/api/v1/product-groups/:groupId/reject", ({ params }) => {
    const group = groups.find((item) => item.id === params.groupId);
    if (!group) return notFound();
    const updated: ProductGroup = { ...group, status: "rejected" };
    groups = groups.map((item) => (item.id === group.id ? updated : item));
    return HttpResponse.json(updated);
  }),
];
