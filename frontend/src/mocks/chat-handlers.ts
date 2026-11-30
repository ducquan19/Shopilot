import type { components } from "@shopilot/api-types";
import { delay, http, HttpResponse } from "msw";

import {
  DATA_ENDS_AT,
  LAST_QUARTER_TOP5,
  MONTHLY_REVENUE,
  PERIODS,
  QUARTER_TOP5,
  WEEKDAY_REVENUE_LAST_MONTH,
} from "./sample-data";

type Schemas = components["schemas"];
type Answer = Schemas["Answer"];
type Trace = Schemas["Trace"];
type RowSet = Schemas["RowSet"];

/** Starter questions (DESIGN.md → Screens 3, empty state). */
export const SUGGESTIONS = [
  "Tổng doanh thu tháng vừa rồi là bao nhiêu?",
  "Doanh thu tháng 2 là bao nhiêu?",
  "Top 5 sản phẩm bán chạy quý này?",
  "Ngày nào trong tuần bán được nhiều nhất?",
];

const anchor = { date: DATA_ENDS_AT, rule: "latest_data" as const, dataEndsAt: DATA_ENDS_AT };

/** Original tables and columns behind each answer, as ai-services' trace names them (F08). */
const STORE_ORDERS = "Cửa hàng - DanhSachHoaDon";
const STORE_LINES = "Cửa hàng - DanhSachHoaDonChiTiet";
const ONLINE = "Giao hàng online - don-hang-online";
const table = (name: string, columns: string[]) => ({ id: name, name, columns });
const ORDER_REVENUE_TABLES = [
  table(STORE_ORDERS, ["Thời gian", "Trạng thái", "Tổng sau giảm giá"]),
  table(ONLINE, ["Ngày giờ", "Trạng thái", "Thành tiền"]),
];
const PRODUCT_TABLES = [
  table(STORE_ORDERS, ["Thời gian", "Trạng thái"]),
  table(STORE_LINES, ["Tên hàng", "Số lượng", "Thành tiền"]),
  table(ONLINE, ["Ngày giờ", "Trạng thái", "Món", "Số lượng", "Thành tiền"]),
];

/** Workspace rules of the tables read (F08, domains §4.1, the sample's pre-answered questions). */
const FEE_RULE = {
  id: "sample-order-amount-gap-15000",
  subject: "Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon)",
  optionLabel: "Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu",
};
const DUPLICATE_RULE = {
  id: "sample-duplicate-rows",
  subject: "Dòng giống hệt nhau trong DanhSachHoaDonChiTiet",
  optionLabel: "Bị trùng, chỉ giữ một dòng",
};

const REVENUE_METRIC = {
  code: "revenue" as const,
  label: "Doanh thu",
  definition:
    "Tổng tiền của các đơn hoàn thành, mỗi đơn tính một lần. Theo sản phẩm: tổng thành tiền của các món trong đơn hoàn thành.",
};
const ORDER_COUNT_METRIC = {
  code: "order_count" as const,
  label: "Số đơn",
  definition: "Số đơn hoàn thành khác nhau.",
};
const UNITS_METRIC = {
  code: "units_sold" as const,
  label: "Số lượng bán",
  definition: "Tổng số lượng của các dòng hàng trong đơn hoàn thành.",
};

const LAST_MONTH = PERIODS.last_month.period;
const FEBRUARY = { label: "tháng 2", start: "2026-02-01", end: "2026-02-28", partial: false };
const THIS_QUARTER = PERIODS.this_quarter.period;
const LAST_QUARTER = { label: "quý trước", start: "2026-04-01", end: "2026-06-30", partial: false };

function trace(
  periods: Trace["periods"],
  sql: string,
  rowCount: number,
  {
    metrics = [REVENUE_METRIC],
    tables = ORDER_REVENUE_TABLES,
    rules = [FEE_RULE],
  }: Partial<Pick<Trace, "metrics" | "tables" | "rules">> = {},
): Trace {
  return { periods, metrics, tables, rules, sql, rowCount };
}

function answer(partial: Partial<Answer> & Pick<Answer, "text">): Answer {
  return {
    answerId: `ans-${Math.random().toString(36).slice(2, 10)}`,
    kind: "answer",
    isEstimate: false,
    anchor,
    followups: [],
    visual: null,
    trace: null,
    ...partial,
  };
}

const COMPLETED_REVENUE =
  "coalesce(sum(order_amount) FILTER (WHERE status = 'completed'), 0) AS value";
const between = (start: string, end: string) =>
  `event_date BETWEEN DATE '${start}' AND DATE '${end}'`;
const REVENUE_SQL = (start: string, end: string) =>
  `SELECT ${COMPLETED_REVENUE} FROM v_orders WHERE ${between(start, end)}`;
const GROUPED_REVENUE_SQL = (key: string, expression: string, start: string, end: string) =>
  `SELECT ${expression} AS ${key}, ${COMPLETED_REVENUE} FROM v_orders WHERE ${between(start, end)} GROUP BY ${expression} ORDER BY ${key}`;
const TOP_PRODUCTS_SQL = (start: string, end: string) =>
  [
    `SELECT product AS product, coalesce(sum(line_amount) FILTER (WHERE status = 'completed'), 0) AS value FROM v_tx WHERE ${between(start, end)} GROUP BY product ORDER BY product`,
    `SELECT product AS product, coalesce(sum(quantity) FILTER (WHERE status = 'completed'), 0) AS value FROM v_tx WHERE ${between(start, end)} GROUP BY product ORDER BY product`,
  ].join(";\n");

const PRODUCT_NOTE = "Doanh thu theo sản phẩm chỉ tính tiền hàng, chưa gồm phụ thu của đơn.";

function productTable(rows: { name: string; revenue: number; quantity: number }[]): RowSet {
  return {
    columns: [
      { key: "product", label: "Sản phẩm", format: "text" },
      { key: "revenue", label: "Doanh thu", format: "money" },
      { key: "quantity", label: "Số lượng", format: "number" },
    ],
    rows: rows.map((row) => ({ product: row.name, revenue: row.revenue, quantity: row.quantity })),
  };
}

/** Lowercase, no diacritics, no punctuation: questions match "with or without diacritics" (F07). */
export function normalizeQuestion(question: string): string {
  return question
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Canned answers for the F07 must-answer questions and a few more. Numbers, SQL and row counts
 * are what ai-services returns for the same question on the sample data.
 */
export function answerFor(question: string): Answer {
  const q = normalizeQuestion(question);
  const lastMonth = PERIODS.last_month;

  if (q.includes("loi he thong")) {
    return answer({ kind: "error", text: "Có lỗi, vui lòng thử lại", anchor: null });
  }
  if (q.includes("cao hon thang 2")) {
    return answer({
      text: "Doanh thu tháng 08/2026 là 421.295.000đ, cao hơn tháng 2/2026 là 222.089.500đ (+111,5%).",
      visual: {
        type: "bar",
        xKey: "month",
        yKeys: ["revenue"],
        data: {
          columns: [
            { key: "month", label: "Tháng", format: "text" },
            { key: "revenue", label: "Doanh thu", format: "money" },
          ],
          rows: [
            { month: "02/2026", revenue: 199_205_500 },
            { month: "08/2026", revenue: 421_295_000 },
          ],
        },
      },
      trace: trace(
        [LAST_MONTH, FEBRUARY],
        [REVENUE_SQL("2026-08-01", "2026-08-31"), REVENUE_SQL("2026-02-01", "2026-02-28")].join(
          ";\n",
        ),
        8566,
      ),
      followups: [
        "Sản phẩm nào đóng góp nhiều nhất vào phần tăng?",
        "So với cùng kỳ năm ngoái?",
        "Doanh thu theo kênh tháng 8?",
      ],
    });
  }
  if (q.includes("doanh thu thang 2")) {
    return answer({
      text: "Doanh thu tháng 2/2026 là 199.205.500đ.",
      // Online orders start later: February reads only the store's order table.
      trace: trace([FEBRUARY], REVENUE_SQL("2026-02-01", "2026-02-28"), 2893, {
        tables: ORDER_REVENUE_TABLES.slice(0, 1),
      }),
      followups: [
        "Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?",
        "Doanh thu theo tháng năm nay?",
      ],
    });
  }
  if (q.includes("doanh thu thang vua roi")) {
    return answer({
      text: "Tổng doanh thu tháng 08/2026 (tháng vừa rồi) là 421.295.000đ, từ 5.523 đơn đã hoàn thành.",
      trace: trace(
        [LAST_MONTH],
        [
          REVENUE_SQL("2026-08-01", "2026-08-31"),
          `SELECT count(*) FILTER (WHERE status = 'completed') AS value FROM v_orders WHERE ${between("2026-08-01", "2026-08-31")}`,
        ].join(";\n"),
        5673,
        {
          metrics: [REVENUE_METRIC, ORDER_COUNT_METRIC],
          tables: [
            table(STORE_ORDERS, ["Mã hóa đơn", "Thời gian", "Trạng thái", "Tổng sau giảm giá"]),
            table(ONLINE, ["Mã đơn", "Ngày giờ", "Trạng thái", "Thành tiền"]),
          ],
        },
      ),
      followups: [
        "Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?",
        "Doanh thu theo kênh tháng 8?",
      ],
    });
  }
  if (q.includes("top 5")) {
    return answer({
      text: `Quý 3/2026 (01/07–14/09, chưa trọn quý), 5 sản phẩm có doanh thu cao nhất: ${PRODUCT_NOTE}`,
      visual: { type: "table", xKey: null, yKeys: [], data: productTable(QUARTER_TOP5) },
      trace: trace([THIS_QUARTER], TOP_PRODUCTS_SQL("2026-07-01", "2026-09-14"), 21_417, {
        metrics: [REVENUE_METRIC, UNITS_METRIC],
        tables: PRODUCT_TABLES,
        rules: [DUPLICATE_RULE],
      }),
      followups: ["Thế còn quý trước?", "Doanh thu theo kênh tháng 8?"],
    });
  }
  if (q.includes("quy truoc")) {
    return answer({
      text: `Quý 2/2026 (01/04–30/06), 5 sản phẩm có doanh thu cao nhất: ${PRODUCT_NOTE}`,
      visual: { type: "table", xKey: null, yKeys: [], data: productTable(LAST_QUARTER_TOP5) },
      trace: trace([LAST_QUARTER], TOP_PRODUCTS_SQL("2026-04-01", "2026-06-30"), 22_361, {
        metrics: [REVENUE_METRIC, UNITS_METRIC],
        tables: PRODUCT_TABLES,
        rules: [DUPLICATE_RULE],
      }),
      followups: ["Top 5 sản phẩm bán chạy quý này?"],
    });
  }
  if (q.includes("ngay nao trong tuan")) {
    return answer({
      text: "Tháng 08/2026, Thứ Hai bán được nhiều nhất với 71.753.000đ, chiếm 17,0% doanh thu tháng.",
      visual: {
        type: "bar",
        xKey: "weekday",
        yKeys: ["revenue"],
        data: {
          columns: [
            { key: "weekday", label: "Ngày trong tuần", format: "text" },
            { key: "revenue", label: "Doanh thu", format: "money" },
          ],
          rows: WEEKDAY_REVENUE_LAST_MONTH.map(([weekday, revenue]) => ({ weekday, revenue })),
        },
      },
      trace: trace(
        [LAST_MONTH],
        GROUPED_REVENUE_SQL("weekday", "isodow(event_date)", "2026-08-01", "2026-08-31"),
        5673,
      ),
      followups: ["Doanh thu theo kênh tháng 8?"],
    });
  }
  if (q.includes("theo thang")) {
    const months = MONTHLY_REVENUE.filter(
      (item) => item.month >= "2025-09" && item.month <= "2026-08",
    );
    return answer({
      text: "Doanh thu 12 tháng gần nhất (09/2025–08/2026), cao nhất tháng 08/2026 với 421.295.000đ.",
      visual: {
        type: "line",
        xKey: "month",
        yKeys: ["revenue"],
        data: {
          columns: [
            { key: "month", label: "Tháng", format: "text" },
            { key: "revenue", label: "Doanh thu", format: "money" },
          ],
          rows: months.map((item) => ({
            month: `${item.month.slice(5)}/${item.month.slice(0, 4)}`,
            revenue: item.revenue,
          })),
        },
      },
      trace: trace(
        [{ label: "12 tháng gần nhất", start: "2025-09-01", end: "2026-08-31", partial: false }],
        GROUPED_REVENUE_SQL("month", "strftime(event_date, '%Y-%m')", "2025-09-01", "2026-08-31"),
        52_698,
      ),
      followups: ["Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?"],
    });
  }
  if (q.includes("theo kenh")) {
    return answer({
      text: "Tháng 08/2026, Cửa hàng đóng góp nhiều nhất: 315.329.500đ (74,8%).",
      visual: {
        type: "bar",
        xKey: "channel",
        yKeys: ["revenue"],
        data: {
          columns: [
            { key: "channel", label: "Kênh", format: "text" },
            { key: "revenue", label: "Doanh thu", format: "money" },
          ],
          rows: lastMonth.channels.map(([channel, revenue]) => ({ channel, revenue })),
        },
      },
      trace: trace(
        [LAST_MONTH],
        GROUPED_REVENUE_SQL("channel", "channel", "2026-08-01", "2026-08-31"),
        5673,
        {
          tables: [
            table(STORE_ORDERS, ["Thời gian", "Trạng thái", "Tổng sau giảm giá"]),
            table(ONLINE, ["Ngày giờ", "Trạng thái", "Kênh", "Thành tiền"]),
          ],
        },
      ),
      followups: ["Doanh thu GrabFood tháng 8 là bao nhiêu?"],
    });
  }
  if (q.includes("thoi tiet") || q.includes("bong da")) {
    return answer({
      kind: "out_of_scope",
      text: "Shopilot chỉ trả lời câu hỏi về dữ liệu bán hàng của cửa hàng bạn.",
      followups: SUGGESTIONS.slice(0, 2),
    });
  }
  return answer({
    kind: "not_found",
    text: "Không tìm thấy thông tin này trong dữ liệu.",
    availableData: [
      "Đơn hàng từ 01/02/2025 đến 14/09/2026",
      "Kênh bán: Cửa hàng, GrabFood, ShopeeFood",
      "51 sản phẩm",
      "Chỉ số: Doanh thu, Số đơn, Số lượng bán, Giá trị đơn trung bình, Tỷ lệ hủy, Tỷ lệ trả hàng, Số khách hàng, Tỷ lệ khách quay lại, Lợi nhuận gộp",
    ],
    followups: ["Doanh thu theo kênh tháng 8?", "Doanh thu theo tháng năm nay?"],
  });
}

/** "Xem dữ liệu gốc": the columns ai-services returns for `v_orders` (≤ 50 rows). */
const SOURCE_ROWS: RowSet = {
  columns: [
    { key: "event_date", label: "Ngày", format: "date" },
    { key: "record_id", label: "Mã đơn", format: "text" },
    { key: "channel", label: "Kênh", format: "text" },
    { key: "status", label: "Trạng thái", format: "text" },
    { key: "order_amount", label: "Số tiền", format: "money" },
    { key: "source_table", label: "Bảng", format: "text" },
  ],
  rows: Array.from({ length: 50 }, (_, index) => {
    const online = index % 4 === 3;
    return {
      event_date: `2026-08-${String(Math.floor(index / 25) + 1).padStart(2, "0")}`,
      record_id: online ? `OL${String(26080001 + index)}` : `HD${String(208_001 + index)}`,
      channel: online ? (index % 8 === 3 ? "GrabFood" : "ShopeeFood") : "Cửa hàng",
      status: index % 23 === 11 ? "Đã hủy" : "Hoàn thành",
      order_amount: 29_000 + ((index * 17_000) % 120_000),
      source_table: online ? ONLINE : STORE_ORDERS,
    };
  }),
};

/** Short delay in the browser so the loading state is visible; none in tests. */
const thinking = () => delay(process.env.NODE_ENV === "test" ? 0 : 900);

type Conversation = Schemas["Conversation"];

/** Conversations of the signed-in workspace, newest first (F11). Reset on page reload. */
let conversations: Conversation[] = [];
let nextConversation = 1;
let nextMessage = 1;

export function resetChatMocks(): void {
  conversations = [];
  nextConversation = 1;
  nextMessage = 1;
}

const notFound = () =>
  HttpResponse.json<Schemas["Error"]>(
    { code: "NOT_FOUND", message: "Không tìm thấy" },
    { status: 404 },
  );

const summary = ({ id, title, createdAt }: Conversation) => ({ id, title, createdAt });

/** Chat endpoints (F07, F08, F11). */
export const chatHandlers = [
  http.get("*/api/v1/chat/suggestions", () => HttpResponse.json(SUGGESTIONS)),

  http.post("*/api/v1/conversations", () => {
    const conversation: Conversation = {
      id: `conv-${nextConversation++}`,
      title: null,
      createdAt: new Date().toISOString(),
      messages: [],
    };
    conversations = [conversation, ...conversations];
    return HttpResponse.json(summary(conversation), { status: 201 });
  }),

  http.get("*/api/v1/conversations", () =>
    // Conversations without a question are not listed.
    HttpResponse.json(conversations.filter((item) => item.messages.length > 0).map(summary)),
  ),

  http.get("*/api/v1/conversations/:conversationId", ({ params }) => {
    const conversation = conversations.find((item) => item.id === params.conversationId);
    return conversation ? HttpResponse.json(conversation) : notFound();
  }),

  http.delete("*/api/v1/conversations/:conversationId", ({ params }) => {
    const exists = conversations.some((item) => item.id === params.conversationId);
    conversations = conversations.filter((item) => item.id !== params.conversationId);
    return exists ? new HttpResponse(null, { status: 204 }) : notFound();
  }),

  http.post("*/api/v1/conversations/:conversationId/messages", async ({ params, request }) => {
    const conversation = conversations.find((item) => item.id === params.conversationId);
    if (!conversation) return notFound();
    const body = (await request.json()) as { question?: unknown };
    const question = typeof body.question === "string" ? body.question.slice(0, 500) : "";
    await thinking();
    const message = {
      id: `msg-${nextMessage++}`,
      question,
      answer: answerFor(question),
      createdAt: new Date().toISOString(),
    };
    conversation.messages.push(message);
    // The first question becomes the title (max 80 characters).
    conversation.title ??= question.slice(0, 80);
    return HttpResponse.json(message);
  }),

  http.get("*/api/v1/messages/:messageId/source-rows", () => HttpResponse.json(SOURCE_ROWS)),
];
