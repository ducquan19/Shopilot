import type { components } from "@shopilot/api-types";
import { delay, http, HttpResponse } from "msw";

import { CHANNEL_SHARE, DATA_ENDS_AT, MONTHLY_REVENUE, QUARTER_TOP5 } from "./sample-data";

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
const SOURCES = [
  {
    id: "tbl-shopee",
    name: "Shopee - Đơn hàng",
    columns: ["Ngày đặt hàng", "Tổng giá trị đơn hàng (VND)", "Trạng thái đơn hàng"],
  },
  {
    id: "tbl-tiktok",
    name: "TikTok Shop",
    columns: ["Created Time", "Order Amount", "Order Status"],
  },
  { id: "tbl-facebook", name: "Facebook - Sổ bán hàng", columns: ["Ngày bán", "Thành tiền"] },
];
/** Workspace rules that touched the rows read (F08, domains §4.1). */
const RULES: Trace["rules"] = [
  {
    id: "rule-1",
    subject: "Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon)",
    optionLabel: "Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu",
  },
];
const REVENUE_METRIC = {
  code: "revenue" as const,
  label: "Doanh thu",
  definition: "tổng tiền các đơn đã hoàn thành",
};

const LAST_MONTH = {
  label: "tháng vừa rồi",
  start: "2026-10-01",
  end: "2026-10-31",
  partial: false,
};
const FEBRUARY = { label: "tháng 2", start: "2026-02-01", end: "2026-02-28", partial: false };
const THIS_QUARTER = { label: "quý này", start: "2026-10-01", end: "2026-11-15", partial: true };
const LAST_QUARTER = { label: "quý trước", start: "2026-07-01", end: "2026-09-30", partial: false };

function trace(
  periods: Trace["periods"],
  sql: string,
  rowCount: number,
  metrics = [REVENUE_METRIC],
): Trace {
  return { periods, metrics, tables: SOURCES, rules: RULES, sql, rowCount };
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

const REVENUE_SQL = (start: string, end: string) => `SELECT SUM(amount) AS doanh_thu
FROM v_orders
WHERE status = 'completed'
  AND order_date BETWEEN '${start}' AND '${end}';`;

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

/** Canned answers for the F07 must-answer questions and a few more, using the shared sample data. */
export function answerFor(question: string): Answer {
  const q = normalizeQuestion(question);

  if (q.includes("loi he thong")) {
    return answer({ kind: "error", text: "Có lỗi, vui lòng thử lại", anchor: null });
  }
  if (q.includes("cao hon thang 2")) {
    return answer({
      text: "Doanh thu tháng 10/2026 là 182.450.000đ, cao hơn tháng 2/2026 là 41.200.000đ (+29,2%).",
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
            { month: "02/2026", revenue: 141_250_000 },
            { month: "10/2026", revenue: 182_450_000 },
          ],
        },
      },
      trace: trace(
        [LAST_MONTH, FEBRUARY],
        `SELECT DATE_TRUNC('month', order_date) AS thang, SUM(amount) AS doanh_thu
FROM v_orders
WHERE status = 'completed'
  AND (order_date BETWEEN '2026-10-01' AND '2026-10-31'
    OR order_date BETWEEN '2026-02-01' AND '2026-02-28')
GROUP BY 1;`,
        2318,
      ),
      followups: [
        "Sản phẩm nào đóng góp nhiều nhất vào phần tăng?",
        "So với cùng kỳ năm ngoái?",
        "Doanh thu theo kênh tháng 10?",
      ],
    });
  }
  if (q.includes("doanh thu thang 2")) {
    return answer({
      text: "Doanh thu tháng 2/2026 là 141.250.000đ.",
      trace: trace([FEBRUARY], REVENUE_SQL("2026-02-01", "2026-02-28"), 912),
      followups: [
        "Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?",
        "Doanh thu theo tháng năm nay?",
      ],
    });
  }
  if (q.includes("doanh thu thang vua roi")) {
    return answer({
      text: "Tổng doanh thu tháng 10/2026 (tháng vừa rồi) là 182.450.000đ, từ 1.186 đơn đã hoàn thành.",
      trace: trace([LAST_MONTH], REVENUE_SQL("2026-10-01", "2026-10-31"), 1186),
      followups: [
        "Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?",
        "Doanh thu theo kênh tháng 10?",
      ],
    });
  }
  if (q.includes("top 5")) {
    return answer({
      text: "Quý 4/2026 (01/10–15/11, chưa trọn quý), 5 sản phẩm có doanh thu cao nhất:",
      visual: { type: "table", xKey: null, yKeys: [], data: productTable(QUARTER_TOP5) },
      trace: trace(
        [THIS_QUARTER],
        `SELECT product, SUM(amount) AS doanh_thu, SUM(quantity) AS so_luong
FROM v_tx
WHERE status = 'completed'
  AND event_time BETWEEN '2026-10-01' AND '2026-11-15'
GROUP BY product
ORDER BY doanh_thu DESC
LIMIT 5;`,
        1735,
      ),
      followups: ["Thế còn quý trước?", "Doanh thu theo kênh tháng 10?"],
    });
  }
  if (q.includes("quy truoc")) {
    return answer({
      text: "Quý 3/2026 (01/07–30/09), 5 sản phẩm có doanh thu cao nhất:",
      visual: {
        type: "table",
        xKey: null,
        yKeys: [],
        data: productTable([
          { name: "Áo thun basic cotton", revenue: 41_200_000, quantity: 274 },
          { name: "Áo sơ mi linen", revenue: 33_650_000, quantity: 141 },
          { name: "Quần jean ống suông", revenue: 31_900_000, quantity: 122 },
          { name: "Váy hoa nhí", revenue: 27_300_000, quantity: 137 },
          { name: "Quần short kaki", revenue: 19_850_000, quantity: 128 },
        ]),
      },
      trace: trace(
        [LAST_QUARTER],
        `SELECT product, SUM(amount) AS doanh_thu, SUM(quantity) AS so_luong
FROM v_tx
WHERE status = 'completed'
  AND event_time BETWEEN '2026-07-01' AND '2026-09-30'
GROUP BY product
ORDER BY doanh_thu DESC
LIMIT 5;`,
        2905,
      ),
      followups: ["Top 5 sản phẩm bán chạy quý này?"],
    });
  }
  if (q.includes("ngay nao trong tuan")) {
    const days = [
      ["Thứ 2", 21_300_000],
      ["Thứ 3", 22_800_000],
      ["Thứ 4", 24_100_000],
      ["Thứ 5", 23_500_000],
      ["Thứ 6", 29_700_000],
      ["Thứ 7", 34_250_000],
      ["Chủ nhật", 26_800_000],
    ] as const;
    return answer({
      text: "Tháng 10/2026, Thứ 7 bán được nhiều nhất với 34.250.000đ, chiếm 18,8% doanh thu tháng.",
      visual: {
        type: "bar",
        xKey: "weekday",
        yKeys: ["revenue"],
        data: {
          columns: [
            { key: "weekday", label: "Ngày trong tuần", format: "text" },
            { key: "revenue", label: "Doanh thu", format: "money" },
          ],
          rows: days.map(([weekday, revenue]) => ({ weekday, revenue })),
        },
      },
      trace: trace(
        [LAST_MONTH],
        `SELECT DAYOFWEEK(order_date) AS thu, SUM(amount) AS doanh_thu
FROM v_orders
WHERE status = 'completed'
  AND order_date BETWEEN '2026-10-01' AND '2026-10-31'
GROUP BY 1;`,
        1186,
      ),
      followups: ["Doanh thu theo kênh tháng 10?"],
    });
  }
  if (q.includes("theo thang")) {
    return answer({
      text: "Doanh thu 12 tháng gần nhất (11/2025–10/2026), cao nhất tháng 10/2026 với 182.450.000đ.",
      visual: {
        type: "line",
        xKey: "month",
        yKeys: ["revenue"],
        data: {
          columns: [
            { key: "month", label: "Tháng", format: "text" },
            { key: "revenue", label: "Doanh thu", format: "money" },
          ],
          rows: MONTHLY_REVENUE.map((item) => ({
            month: `${item.month.slice(5)}/${item.month.slice(0, 4)}`,
            revenue: item.revenue,
          })),
        },
      },
      trace: trace(
        [{ label: "12 tháng gần nhất", start: "2025-11-01", end: "2026-10-31", partial: false }],
        `SELECT DATE_TRUNC('month', order_date) AS thang, SUM(amount) AS doanh_thu
FROM v_orders
WHERE status = 'completed'
GROUP BY 1 ORDER BY 1;`,
        14_230,
      ),
      followups: ["Tháng vừa rồi doanh thu cao hơn tháng 2 bao nhiêu?"],
    });
  }
  if (q.includes("theo kenh")) {
    return answer({
      text: "Tháng 10/2026, Shopee đóng góp nhiều nhất: 94.874.000đ (52%).",
      visual: {
        type: "bar",
        xKey: "channel",
        yKeys: ["revenue"],
        data: {
          columns: [
            { key: "channel", label: "Kênh", format: "text" },
            { key: "revenue", label: "Doanh thu", format: "money" },
          ],
          rows: CHANNEL_SHARE.map((item) => ({
            channel: item.channel,
            revenue: Math.round((182_450_000 * item.sharePct) / 100),
          })),
        },
      },
      trace: trace(
        [LAST_MONTH],
        `SELECT channel, SUM(amount) AS doanh_thu
FROM v_orders
WHERE status = 'completed'
  AND order_date BETWEEN '2026-10-01' AND '2026-10-31'
GROUP BY channel;`,
        1186,
      ),
      followups: ["Doanh thu Facebook tháng 10 là bao nhiêu?"],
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
      "Shopee - Đơn hàng · 1.842 dòng",
      "TikTok Shop · 1.117 dòng",
      "Facebook - Sổ bán hàng · 604 dòng",
      "Danh mục sản phẩm · 86 sản phẩm",
    ],
    followups: ["Doanh thu theo kênh tháng 10?", "Doanh thu theo tháng năm nay?"],
  });
}

const SOURCE_ROWS: RowSet = {
  columns: [
    { key: "order_id", label: "Mã đơn hàng", format: "text" },
    { key: "order_date", label: "Ngày đặt hàng", format: "datetime" },
    { key: "source", label: "Nguồn", format: "text" },
    { key: "amount", label: "Số tiền", format: "money" },
    { key: "status", label: "Trạng thái", format: "text" },
  ],
  rows: Array.from({ length: 50 }, (_, index) => ({
    order_id: `SP2610${String(15001 + index)}`,
    order_date: `2026-10-${String((index % 28) + 1).padStart(2, "0")}T${String(9 + (index % 12)).padStart(2, "0")}:15:00+07:00`,
    source: ["Shopee", "TikTok Shop", "Facebook"][index % 3] ?? "Shopee",
    amount: 120_000 + ((index * 37_000) % 400_000),
    status: "Hoàn thành",
  })),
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
