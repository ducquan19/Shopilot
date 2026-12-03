import {
  changeLabel,
  isOverviewEmpty,
  kpiFormat,
  monthRangeCaption,
  periodCaption,
  recommendationDetail,
  monthlyChartCaption,
  periodMonths,
} from "./overview-format";
import type { Kpi, OverviewPeriod, Period, Recommendation } from "./overview.types";

const period = (start: string, end: string, partial = false): Period => ({
  label: "",
  start,
  end,
  partial,
});

describe("periodCaption (F09, DESIGN.md → Screens 2)", () => {
  test.each([
    ["last-month", "last_month", period("2026-10-01", "2026-10-31"), "Tháng 10/2026"],
    [
      "quarter-partial",
      "this_quarter",
      period("2026-10-01", "2026-11-15", true),
      "Quý 4/2026 (01/10–15/11, chưa trọn quý)",
    ],
    ["quarter-complete", "this_quarter", period("2026-07-01", "2026-09-30"), "Quý 3/2026"],
    [
      "year-partial",
      "this_year",
      period("2026-01-01", "2026-11-15", true),
      "Năm 2026 (01/01–15/11, chưa trọn năm)",
    ],
    ["all", "all", period("2025-11-01", "2026-11-15"), "01/11/2025 – 15/11/2026"],
  ] as const)("%s", (_id, key, value, expected) => {
    expect(periodCaption(key, value)).toBe(expected);
  });
});

describe("changeLabel", () => {
  test.each([
    ["last_month", "so với tháng trước"],
    ["this_quarter", "so với quý trước"],
    ["this_year", "so với năm trước"],
    ["all", null],
  ] as const)("%s", (key: OverviewPeriod, expected) => {
    expect(changeLabel(key)).toBe(expected);
  });
});

describe("kpiFormat", () => {
  test.each([
    ["revenue", "money"],
    ["aov", "money"],
    ["order_count", "number"],
    ["units_sold", "number"],
  ] as const)("%s", (metric, expected) => {
    expect(kpiFormat(metric)).toBe(expected);
  });
});

describe("monthRangeCaption", () => {
  test.each([
    ["range", [{ month: "2025-11" }, { month: "2026-10" }], "11/2025 – 10/2026"],
    ["empty", [], undefined],
  ])("%s", (_id, months, expected) => {
    expect(monthRangeCaption(months)).toBe(expected);
  });
});

const recommendation = (impactVnd: number | null): Recommendation => ({
  id: "r1",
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
      question: "Doanh thu áo khoác tháng 12/2025?",
    },
  ],
  action: "Nhập thêm khoảng 300 áo khoác.",
  impactVnd,
  assumptions: [],
  confidence: "high",
  feedback: null,
});

describe("recommendationDetail", () => {
  test.each([
    ["with-impact", 35_000_000, "+35 triệu doanh thu dự kiến"],
    [
      "no-impact-uses-finding",
      null,
      "Tháng 12/2025, nhóm áo khoác bán gấp 2,4 lần trung bình tháng.",
    ],
  ])("%s", (_id, impact, expected) => {
    expect(recommendationDetail(recommendation(impact))).toBe(expected);
  });
});

describe("isOverviewEmpty", () => {
  const kpi = (value: number | null): Kpi => ({
    metric: "revenue",
    label: "Doanh thu",
    value,
    previousValue: null,
    changePct: null,
  });
  test.each([
    ["no-data", { kpis: [kpi(null)], monthlyRevenue: [], topProducts: [] }, true],
    ["has-kpi", { kpis: [kpi(1)], monthlyRevenue: [], topProducts: [] }, false],
    ["has-months", { kpis: [kpi(null)], monthlyRevenue: [{}], topProducts: [] }, false],
  ])("%s", (_id, value, expected) => {
    expect(isOverviewEmpty(value)).toBe(expected);
  });
});

describe("periodMonths and monthlyChartCaption (F09 chart highlight)", () => {
  const months = ["2025-02", "2026-06", "2026-07", "2026-08", "2026-09"].map((month) => ({
    month,
    revenue: 1,
  }));
  const period = (start: string, end: string): Period => ({
    label: "",
    start,
    end,
    partial: false,
  });

  it.each([
    ["last_month", period("2026-08-01", "2026-08-31"), { from: "08/2026", to: "08/2026" }],
    ["this_quarter", period("2026-07-01", "2026-09-14"), { from: "07/2026", to: "09/2026" }],
    ["this_year", period("2026-01-01", "2026-09-14"), { from: "06/2026", to: "09/2026" }],
    ["all", period("2025-02-01", "2026-09-14"), null],
  ] as const)("%s", (key, selected, expected) => {
    expect(periodMonths(key as OverviewPeriod, selected, months)).toEqual(expected);
  });

  it("names the shaded months in the caption", () => {
    expect(monthlyChartCaption(months, { from: "07/2026", to: "09/2026" })).toBe(
      "02/2025 – 09/2026 · Vùng tô: 07/2026 – 09/2026",
    );
    expect(monthlyChartCaption(months, { from: "08/2026", to: "08/2026" })).toBe(
      "02/2025 – 09/2026 · Vùng tô: 08/2026",
    );
    expect(monthlyChartCaption(months, null)).toBe("02/2025 – 09/2026");
  });
});
