import { calculationDetails, dataUntil, formatCell, splitNumbers } from "./answer-format";
import type { Trace } from "./chat.types";

const numbers = (text: string) =>
  splitNumbers(text)
    .filter((segment) => segment.number)
    .map((segment) => segment.text);

describe("splitNumbers (bold numbers in answers)", () => {
  test.each([
    [
      "design-answer",
      "Doanh thu tháng 10/2026 là 182.450.000đ, cao hơn tháng 2/2026 là 41.200.000đ (+29,2%).",
      ["182.450.000đ", "41.200.000đ", "+29,2%"],
    ],
    ["grouped-count", "2.318 dòng dữ liệu", ["2.318"]],
    ["negative-percent", "giảm −2,4% so với tháng trước", ["−2,4%"]],
    ["dates-are-not-bold", "Quý 4/2026 (01/10–15/11)", []],
    ["no-numbers", "Không tìm thấy thông tin này trong dữ liệu.", []],
  ])("%s", (_id, text, expected) => {
    expect(numbers(text)).toEqual(expected);
    expect(
      splitNumbers(text)
        .map((segment) => segment.text)
        .join(""),
    ).toBe(text);
  });
});

describe("formatCell", () => {
  test.each([
    ["money", 182_450_000, "money", "182.450.000đ"],
    ["number", 1186, "number", "1.186"],
    ["percent", 52, "percent", "52%"],
    ["date", "2026-10-31", "date", "31/10/2026"],
    ["datetime", "2026-10-15T14:22:00+07:00", "datetime", "15/10/2026 14:22"],
    ["text", "Shopee", "text", "Shopee"],
    ["null", null, "money", "—"],
    ["boolean", true, "text", "Có"],
  ] as const)("%s", (_id, value, format, expected) => {
    expect(formatCell(value, format)).toBe(expected);
  });
});

describe("dataUntil", () => {
  test.each([
    ["latest-data", { date: "2026-11-15", rule: "latest_data" as const }, "Dữ liệu đến 15/11/2026"],
    [
      "today-with-older-data",
      { date: "2026-11-29", rule: "today" as const, dataEndsAt: "2026-11-15" },
      "Dữ liệu đến 15/11/2026",
    ],
    ["missing", null, undefined],
  ])("%s", (_id, anchor, expected) => {
    expect(dataUntil(anchor)).toBe(expected);
  });
});

describe("calculationDetails (F08)", () => {
  const trace: Trace = {
    periods: [
      { label: "tháng vừa rồi", start: "2026-10-01", end: "2026-10-31", partial: false },
      { label: "tháng 2", start: "2026-02-01", end: "2026-02-28", partial: false },
    ],
    metrics: [
      { code: "revenue", label: "Doanh thu", definition: "tổng tiền các đơn đã hoàn thành" },
    ],
    tables: [{ id: "t1", name: "Shopee - Đơn hàng", columns: ["Ngày đặt hàng"] }],
    rules: [
      {
        id: "r1",
        subject: "Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon)",
        optionLabel: "Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu",
      },
    ],
    sql: "SELECT 1",
    rowCount: 2318,
  };

  it("matches the panel in DESIGN.md → Screens 3", () => {
    expect(calculationDetails(trace, { date: "2026-11-15", rule: "latest_data" })).toEqual({
      periods: ["tháng vừa rồi = 01/10/2026 – 31/10/2026", "tháng 2 = 01/02/2026 – 28/02/2026"],
      anchor: "15/11/2026 (ngày có dữ liệu mới nhất)",
      metrics: ["Doanh thu — tổng tiền các đơn đã hoàn thành"],
      sources: [{ name: "Shopee - Đơn hàng", columns: ["Ngày đặt hàng"] }],
      rules: [
        "Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon): Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu",
      ],
      sql: "SELECT 1",
      rowCount: 2318,
    });
  });
});

describe("calculationDetails without rules", () => {
  it("defaults to no rules when the trace has none", () => {
    const details = calculationDetails(
      {
        periods: [],
        metrics: [],
        tables: [{ id: "t", name: "Bảng", columns: [] }],
        sql: "SELECT 1",
        rowCount: 0,
      },
      null,
    );
    expect(details.rules).toEqual([]);
    expect(details.anchor).toBe("—");
  });
});
