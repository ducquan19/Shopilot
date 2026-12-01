import type { components } from "@shopilot/api-types";
import { http, HttpResponse } from "msw";

import { type MockQuestion, samplePosQuestions, saveRule, statusQuestion } from "./rules-handlers";

type Schemas = components["schemas"];
type ImportBatch = Schemas["ImportBatch"];
type ProductGroup = Schemas["ProductGroup"];
type ErrorBody = Schemas["Error"];

/** Sample batch from DESIGN.md → Screens 6, available at /data/imports/batch-demo. */
export const DEMO_BATCH_ID = "batch-demo";

const STORE_ORDERS_FILE = "DanhSachHoaDon.xlsx";
const STORE_LINES_FILE = "DanhSachHoaDonChiTiet_1.xlsx";

function demoBatch(): ImportBatch {
  return {
    id: DEMO_BATCH_ID,
    status: "needs_confirmation",
    createdAt: "2026-09-15T09:12:00+07:00",
    fileNames: [STORE_ORDERS_FILE, STORE_LINES_FILE],
    files: [
      {
        fileName: STORE_ORDERS_FILE,
        sourceName: "Cửa hàng",
        sizeBytes: 4_508_877,
        status: "accepted",
      },
      {
        fileName: STORE_LINES_FILE,
        sourceName: "Cửa hàng",
        sizeBytes: 4_823_449,
        status: "accepted",
      },
    ],
    tables: [
      {
        stagedTableId: "st-hoadon",
        fileName: STORE_ORDERS_FILE,
        sheetName: null,
        name: "Cửa hàng - DanhSachHoaDon",
        kind: "transaction",
        appendToTableId: null,
        mappingReused: false,
        requiresConfirmation: true,
        warnings: [],
        columns: [
          {
            name: "Mã hóa đơn",
            dataType: "text",
            samples: ["ORD078846", "ORD078847"],
            detectedRole: "record_id",
            confidence: 0.98,
            candidateFor: [],
          },
          {
            name: "Thời gian",
            dataType: "datetime",
            samples: ["14/09/2026 21:40", "14/09/2026 21:52"],
            detectedRole: "event_time",
            confidence: 0.72,
            candidateFor: [],
          },
          {
            name: "Thời gian tạo",
            dataType: "datetime",
            samples: ["14/09/2026 21:41", "14/09/2026 21:53"],
            detectedRole: null,
            confidence: 0.7,
            candidateFor: ["event_time"],
          },
          {
            name: "Mã KH",
            dataType: "text",
            samples: ["KH0043", "KH0117"],
            detectedRole: "customer",
            confidence: 0.9,
            candidateFor: [],
          },
          {
            name: "Tổng sau giảm giá",
            dataType: "money",
            samples: [90_000, 135_000],
            detectedRole: "amount",
            confidence: 0.88,
            candidateFor: [],
          },
          {
            name: "Trạng thái",
            dataType: "text",
            samples: ["xong", "hủy đơn"],
            detectedRole: "status",
            confidence: 0.95,
            candidateFor: [],
          },
          {
            name: "Ghi chú",
            dataType: "text",
            samples: ["Ít đá"],
            detectedRole: null,
            confidence: 0,
            candidateFor: [],
          },
        ],
      },
      {
        stagedTableId: "st-hoadonchitiet",
        fileName: STORE_LINES_FILE,
        sheetName: null,
        name: "Cửa hàng - DanhSachHoaDonChiTiet",
        kind: "transaction",
        appendToTableId: "tbl-pos-lines",
        mappingReused: true,
        requiresConfirmation: false,
        warnings: [],
        columns: [
          {
            name: "Mã hóa đơn",
            dataType: "text",
            samples: ["ORD078847"],
            detectedRole: "record_id",
            confidence: 1,
            candidateFor: [],
          },
          {
            name: "Tên hàng",
            dataType: "text",
            samples: ["Hồng trà sữa (L)"],
            detectedRole: "product",
            confidence: 1,
            candidateFor: [],
          },
          {
            name: "Số lượng",
            dataType: "integer",
            samples: [1],
            detectedRole: "quantity",
            confidence: 1,
            candidateFor: [],
          },
          {
            name: "Thành tiền",
            dataType: "money",
            samples: [45_000],
            detectedRole: "amount",
            confidence: 1,
            candidateFor: [],
          },
          {
            name: "Giá vốn",
            dataType: "money",
            samples: [13_000],
            detectedRole: "cost",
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

const DATA_RANGE = { start: "2025-02-01", end: "2026-09-14" };

function demoReport(): NonNullable<ImportBatch["report"]> {
  return {
    tables: [
      {
        tableId: "tbl-pos-orders",
        tableName: "Cửa hàng - DanhSachHoaDon",
        rowsAdded: 78_847,
        rowsOverwritten: 0,
        rowsSkipped: 0,
        skipReasons: [],
        dateRange: DATA_RANGE,
        unmappedStatusValues: [],
      },
      {
        tableId: "tbl-pos-lines",
        tableName: "Cửa hàng - DanhSachHoaDonChiTiet",
        rowsAdded: 126_186,
        rowsOverwritten: 0,
        rowsSkipped: 3230,
        skipReasons: [{ reason: "dòng trùng đã bỏ theo quy tắc dữ liệu", count: 3230 }],
        dateRange: DATA_RANGE,
        unmappedStatusValues: [],
      },
    ],
    productGroupSuggestions: 12,
  };
}

/** Product names that differ between the POS and the online file (data/sample manifest). */
function demoGroups(): ProductGroup[] {
  const store = (id: string, name: string) => ({
    id,
    name,
    sourceName: "Cửa hàng",
    tableId: "tbl-pos-lines",
  });
  const online = (id: string, name: string) => ({
    id,
    name,
    sourceName: "Giao hàng online",
    tableId: "tbl-online",
  });
  return [
    {
      id: "pg-0",
      status: "confirmed",
      displayName: "Trà sữa trân châu (L)",
      confidence: 0.96,
      members: [store("m-0a", "Trà sữa trân châu (L)"), online("m-0b", "tra sua tran chau size L")],
    },
    {
      id: "pg-1",
      status: "suggested",
      displayName: "Hồng trà sữa (L)",
      confidence: 0.94,
      members: [store("m-1", "Hồng trà sữa (L)"), online("m-2", "hong tra sua size L")],
    },
    {
      id: "pg-2",
      status: "suggested",
      displayName: "Hồng trà sữa (M)",
      confidence: 0.91,
      members: [
        store("m-3", "Hồng trà sữa (M)"),
        store("m-4", "HỒNG TRÀ SỮA (M)"),
        store("m-5", "Hồng Trà Sữa (m)"),
        online("m-6", "Hong tra sua (M)"),
      ],
    },
    {
      id: "pg-3",
      status: "suggested",
      displayName: "Cà phê sữa (M)",
      confidence: 0.86,
      members: [store("m-7", "Cà phê sữa (M)"), online("m-8", "ca phe sua size M")],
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
  const range = DATA_RANGE;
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
