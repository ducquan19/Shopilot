import type { components } from "@shopilot/api-types";

type Schemas = components["schemas"];

/**
 * "Shop mẫu" numbers from DESIGN.md → Screens (data up to 15/11/2026), shared by the overview
 * and chat mocks so the same metric and period give the same number (F09).
 */
export const DATA_ENDS_AT = "2026-11-15";

/** Revenue per month 11/2025–10/2026 (DESIGN.md: 120, 118, 175 … 182 triệu). */
export const MONTHLY_REVENUE: { month: string; revenue: number }[] = [
  ["2025-11", 120_350_000],
  ["2025-12", 118_200_000],
  ["2026-01", 175_400_000],
  ["2026-02", 141_250_000],
  ["2026-03", 130_100_000],
  ["2026-04", 135_600_000],
  ["2026-05", 128_300_000],
  ["2026-06", 140_200_000],
  ["2026-07", 152_400_000],
  ["2026-08", 160_100_000],
  ["2026-09", 162_430_000],
  ["2026-10", 182_450_000],
].map(([month, revenue]) => ({ month: String(month), revenue: Number(revenue) }));

/** Partial November (01–15/11). */
export const NOVEMBER_TO_DATE = 86_300_000;

export const TOP_PRODUCTS_OCTOBER = [
  { name: "Áo khoác dù nam chống nước", revenue: 24_600_000 },
  { name: "Áo thun basic cotton", revenue: 19_850_000 },
  { name: "Quần jean ống suông", revenue: 15_200_000 },
  { name: "Váy hoa nhí", revenue: 12_900_000 },
  { name: "Áo sơ mi linen", revenue: 11_400_000 },
  { name: "Chân váy chữ A", revenue: 9_800_000 },
  { name: "Áo len cổ lọ", revenue: 8_750_000 },
  { name: "Quần short kaki", revenue: 7_300_000 },
  { name: "Áo hoodie nỉ", revenue: 6_950_000 },
  { name: "Đầm suông công sở", revenue: 6_100_000 },
];

export const QUARTER_TOP5 = [
  { name: "Áo khoác dù nam chống nước", revenue: 36_400_000, quantity: 140 },
  { name: "Áo thun basic cotton", revenue: 28_950_000, quantity: 193 },
  { name: "Quần jean ống suông", revenue: 22_100_000, quantity: 85 },
  { name: "Váy hoa nhí", revenue: 18_600_000, quantity: 93 },
  { name: "Áo sơ mi linen", revenue: 16_800_000, quantity: 70 },
];

export const CHANNEL_SHARE = [
  { channel: "Shopee", sharePct: 52 },
  { channel: "TikTok Shop", sharePct: 31 },
  { channel: "Facebook", sharePct: 17 },
];

export const TOP_RECOMMENDATIONS: Schemas["Recommendation"][] = [
  {
    id: "rec-1",
    horizon: "month",
    area: "restock",
    signal: "seasonal_peak",
    title: "Nhập thêm áo khoác trước 10/12",
    finding: "Tháng 12/2025, nhóm áo khoác bán gấp 2,4 lần trung bình tháng.",
    evidence: [
      {
        label: "12/2025",
        value: 58_300_000,
        format: "money",
        question: "Doanh thu áo khoác tháng 12/2025 là bao nhiêu?",
      },
      {
        label: "Trung bình tháng",
        value: 24_100_000,
        format: "money",
        question: "Doanh thu trung bình mỗi tháng của áo khoác?",
      },
    ],
    action: "Nhập thêm khoảng 300 áo khoác, hoàn tất trước 10/12/2026.",
    impactVnd: 35_000_000,
    assumptions: ["Nhu cầu tháng 12/2026 tương tự tháng 12/2025."],
    confidence: "high",
    feedback: null,
  },
  {
    id: "rec-2",
    horizon: "month",
    area: "product",
    signal: "product_declining",
    title: "Xem lại giá Quần jean ống suông",
    finding: "Doanh thu giảm 2 tháng liên tiếp: −28% rồi −31%.",
    evidence: [
      {
        label: "Thay đổi tháng 10",
        value: -31,
        format: "percent",
        question: "Doanh thu Quần jean ống suông theo tháng?",
      },
    ],
    action: "Thử giảm giá 10% hoặc tặng kèm phụ kiện trong 2 tuần.",
    impactVnd: null,
    assumptions: [],
    confidence: "medium",
    feedback: null,
  },
  {
    id: "rec-3",
    horizon: "month",
    area: "promotion",
    signal: "small_orders",
    title: "Thử combo cho đơn dưới 77.000đ",
    finding: "38% số đơn có giá trị dưới một nửa giá trị đơn trung bình.",
    evidence: [
      {
        label: "Tỷ lệ đơn nhỏ",
        value: 38,
        format: "percent",
        question: "Có bao nhiêu đơn dưới 77.000đ tháng vừa rồi?",
      },
    ],
    action: "Tạo combo 2 sản phẩm để tăng giá trị đơn.",
    impactVnd: 12_000_000,
    assumptions: ["Giá trị đơn trung bình không đổi."],
    confidence: "high",
    feedback: null,
  },
];
