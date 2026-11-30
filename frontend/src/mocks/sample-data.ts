import type { components } from "@shopilot/api-types";

type Schemas = components["schemas"];

/**
 * "Shop mẫu" (drinks shop, POS export + online orders) numbers from DESIGN.md → Screens, data
 * from 01/02/2025 to 14/09/2026. Computed by ai-services (`semantic/metrics.py`) on the sample
 * warehouse, so the overview, chat and recommendation mocks agree with each other (F09) and with
 * the real service.
 */
export const DATA_STARTS_AT = "2025-02-01";
export const DATA_ENDS_AT = "2026-09-14";

/** Revenue per month over the full data range; 09/2026 is partial (01–14/09). */
export const MONTHLY_REVENUE: { month: string; revenue: number }[] = [
  ["2025-02", 216_035_000],
  ["2025-03", 259_238_000],
  ["2025-04", 265_206_000],
  ["2025-05", 271_851_000],
  ["2025-06", 264_851_000],
  ["2025-07", 272_919_000],
  ["2025-08", 273_465_000],
  ["2025-09", 271_104_500],
  ["2025-10", 296_102_500],
  ["2025-11", 264_914_500],
  ["2025-12", 305_753_500],
  ["2026-01", 295_408_500],
  ["2026-02", 199_205_500],
  ["2026-03", 309_206_500],
  ["2026-04", 328_321_000],
  ["2026-05", 334_132_500],
  ["2026-06", 325_445_000],
  ["2026-07", 359_942_500],
  ["2026-08", 421_295_000],
  ["2026-09", 194_460_500],
].map(([month, revenue]) => ({ month: String(month), revenue: Number(revenue) }));

export type KpiValues = { revenue: number; orders: number; aov: number; units: number };
type Named = [name: string, revenue: number];

export type PeriodData = {
  period: Schemas["Period"];
  kpis: KpiValues;
  /** Previous period (domains §7: same number of days for a partial period); null = not comparable. */
  previous: KpiValues | null;
  topProducts: Named[];
  channels: Named[];
};

export type PeriodKey = "last_month" | "this_quarter" | "this_year" | "all";

export const PERIODS: Record<PeriodKey, PeriodData> = {
  // vs. 07/2026: +17,0%, +12,8%, +3,7%, +12,3% (DESIGN.md → Screens 2).
  last_month: {
    period: { label: "tháng vừa rồi", start: "2026-08-01", end: "2026-08-31", partial: false },
    kpis: { revenue: 421_295_000, orders: 5523, aov: 76_280, units: 10_470 },
    previous: { revenue: 359_942_500, orders: 4895, aov: 73_533, units: 9320 },
    topProducts: [
      ["Trà sữa trân châu (L)", 58_914_000],
      ["Cà phê sữa (M)", 15_745_000],
      ["Trà đào cam sả (M)", 15_668_000],
      ["Trà sữa trân châu (M)", 14_726_000],
      ["Bạc xỉu (M)", 12_150_500],
      ["Sữa tươi trân châu đường đen (M)", 12_079_000],
      ["Cà phê đen (M)", 10_832_000],
      ["Trà sữa ô long (M)", 10_794_000],
      ["Trà vải (M)", 10_444_000],
      ["Latte (M)", 10_299_000],
    ],
    channels: [
      ["Cửa hàng", 315_329_500],
      ["GrabFood", 62_019_500],
      ["ShopeeFood", 43_946_000],
    ],
  },
  // vs. 01/04–15/06/2026 (same number of days from the start of the quarter).
  this_quarter: {
    period: { label: "quý này", start: "2026-07-01", end: "2026-09-14", partial: true },
    kpis: { revenue: 975_698_000, orders: 12_929, aov: 75_466, units: 24_632 },
    previous: { revenue: 827_660_000, orders: 11_361, aov: 72_851, units: 21_586 },
    topProducts: [
      ["Trà sữa trân châu (L)", 91_185_000],
      ["Cà phê sữa (M)", 39_919_000],
      ["Trà sữa trân châu (M)", 37_889_000],
      ["Trà đào cam sả (M)", 37_521_000],
      ["Bạc xỉu (M)", 30_454_000],
      ["Sữa tươi trân châu đường đen (M)", 27_303_000],
      ["Cà phê đen (M)", 26_776_000],
      ["Đá xay cookie (M)", 25_795_000],
      ["Trà sữa ô long (M)", 25_495_000],
      ["Trà đào cam sả (L)", 25_188_000],
    ],
    channels: [
      ["Cửa hàng", 790_006_500],
      ["GrabFood", 108_442_500],
      ["ShopeeFood", 77_249_000],
    ],
  },
  // 01/01–14/09/2025 starts before the data (01/02/2025): no comparison.
  this_year: {
    period: { label: "năm nay", start: "2026-01-01", end: "2026-09-14", partial: true },
    kpis: { revenue: 2_767_417_000, orders: 37_885, aov: 73_048, units: 71_744 },
    previous: null,
    topProducts: [
      ["Trà sữa trân châu (L)", 144_126_500],
      ["Trà sữa trân châu (M)", 120_759_000],
      ["Trà đào cam sả (M)", 119_542_000],
      ["Cà phê sữa (M)", 119_306_000],
      ["Bạc xỉu (M)", 92_643_000],
      ["Cà phê đen (M)", 85_161_000],
      ["Trà vải (M)", 77_932_000],
      ["Sữa tươi trân châu đường đen (M)", 77_863_000],
      ["Trà đào cam sả (L)", 77_007_000],
      ["Đá xay cookie (M)", 73_963_000],
    ],
    channels: [
      ["Cửa hàng", 2_507_013_500],
      ["GrabFood", 153_661_000],
      ["ShopeeFood", 106_742_500],
    ],
  },
  all: {
    period: { label: "toàn bộ", start: DATA_STARTS_AT, end: DATA_ENDS_AT, partial: false },
    kpis: { revenue: 5_728_857_000, orders: 79_837, aov: 71_757, units: 151_028 },
    previous: null,
    topProducts: [
      ["Trà đào cam sả (M)", 263_104_000],
      ["Trà sữa trân châu (M)", 260_559_000],
      ["Cà phê sữa (M)", 251_683_000],
      ["Trà sữa trân châu (L)", 222_490_500],
      ["Bạc xỉu (M)", 195_101_000],
      ["Cà phê đen (M)", 182_252_000],
      ["Trà vải (M)", 164_282_000],
      ["Trà đào cam sả (L)", 161_160_000],
      ["Sữa tươi trân châu đường đen (M)", 161_065_000],
      ["Trà sữa ô long (M)", 159_162_000],
    ],
    channels: [
      ["Cửa hàng", 5_468_453_500],
      ["GrabFood", 153_661_000],
      ["ShopeeFood", 106_742_500],
    ],
  },
};

/** Top 5 by revenue with units sold, quý này (01/07–14/09/2026). */
export const QUARTER_TOP5 = [
  { name: "Trà sữa trân châu (L)", revenue: 91_185_000, quantity: 1732 },
  { name: "Cà phê sữa (M)", revenue: 39_919_000, quantity: 1377 },
  { name: "Trà sữa trân châu (M)", revenue: 37_889_000, quantity: 862 },
  { name: "Trà đào cam sả (M)", revenue: 37_521_000, quantity: 963 },
  { name: "Bạc xỉu (M)", revenue: 30_454_000, quantity: 910 },
];

/** Top 5 by revenue with units sold, quý trước (01/04–30/06/2026). */
export const LAST_QUARTER_TOP5 = [
  { name: "Trà sữa trân châu (M)", revenue: 45_254_000, quantity: 1041 },
  { name: "Trà đào cam sả (M)", revenue: 44_225_000, quantity: 1135 },
  { name: "Cà phê sữa (M)", revenue: 43_037_000, quantity: 1485 },
  { name: "Bạc xỉu (M)", revenue: 35_144_000, quantity: 1050 },
  { name: "Cà phê đen (M)", revenue: 31_665_000, quantity: 1152 },
];

/** Revenue per weekday, tháng vừa rồi (08/2026). */
export const WEEKDAY_REVENUE_LAST_MONTH: [weekday: string, revenue: number][] = [
  ["Thứ Hai", 71_753_000],
  ["Thứ Ba", 62_758_000],
  ["Thứ Tư", 58_979_000],
  ["Thứ Năm", 60_301_500],
  ["Thứ Sáu", 54_127_000],
  ["Thứ Bảy", 59_002_500],
  ["Chủ nhật", 54_374_000],
];

/** Share in percent with one decimal, as ai-services rounds it. */
export function sharePct(revenue: number, total: number): number {
  return Math.round((revenue / total) * 1000) / 10;
}

/** DESIGN.md → Screens 4, cards 1–3 (the overview shows these three). */
export const TOP_RECOMMENDATIONS: Schemas["Recommendation"][] = [
  {
    id: "rec-1",
    horizon: "month",
    area: "restock",
    signal: "product_rising",
    title: "Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9",
    finding:
      "Tháng 8/2026, Trà sữa trân châu (L) bán gấp 4,1 lần tháng 7 và chiếm 14,0% doanh thu.",
    evidence: [
      {
        label: "07/2026",
        value: 14_472_000,
        format: "money",
        question: "Doanh thu Trà sữa trân châu (L) tháng 7/2026 là bao nhiêu?",
      },
      {
        label: "08/2026",
        value: 58_914_000,
        format: "money",
        question: "Doanh thu Trà sữa trân châu (L) tháng 8/2026 là bao nhiêu?",
      },
    ],
    action: "Tăng lượng trà sữa và trân châu chuẩn bị mỗi ngày trong tháng 9/2026.",
    impactVnd: 44_442_000,
    assumptions: ["Nhu cầu tháng 9/2026 giữ mức tháng 8/2026."],
    confidence: "high",
    feedback: null,
  },
  {
    id: "rec-2",
    horizon: "month",
    area: "channel",
    signal: "channel_shift",
    title: "Giao hàng online đang tăng tỷ trọng",
    finding: "Tỷ trọng doanh thu của Cửa hàng giảm từ 90,6% (07/2026) xuống 74,8% (08/2026).",
    evidence: [
      {
        label: "Cửa hàng 07/2026",
        value: 90.6,
        format: "percent",
        question: "Doanh thu theo kênh tháng 7/2026?",
      },
      {
        label: "Cửa hàng 08/2026",
        value: 74.8,
        format: "percent",
        question: "Doanh thu theo kênh tháng 8/2026?",
      },
    ],
    action: "Rà lại menu, giá và thời gian chuẩn bị đơn trên GrabFood và ShopeeFood.",
    impactVnd: null,
    assumptions: [],
    confidence: "high",
    feedback: null,
  },
  {
    id: "rec-3",
    horizon: "month",
    area: "promotion",
    signal: "strong_weekday",
    title: "Dồn khuyến mãi vào ngày bán chậm",
    finding: "Thứ Ba có doanh thu cao gấp 1,54 lần ngày bán chậm nhất trong tuần (06–08/2026).",
    evidence: [
      {
        label: "Thứ Ba",
        value: 181_121_500,
        format: "money",
        question: "Doanh thu theo ngày trong tuần từ tháng 6 đến tháng 8/2026?",
      },
      {
        label: "Chủ nhật",
        value: 117_578_500,
        format: "money",
        question: "Doanh thu Chủ nhật từ tháng 6 đến tháng 8/2026 là bao nhiêu?",
      },
    ],
    action: "Chạy khuyến mãi vào Chủ nhật, ngày bán chậm nhất, thay vì dàn đều cả tuần.",
    impactVnd: null,
    assumptions: [],
    confidence: "medium",
    feedback: null,
  },
];
