import {
  formatDate,
  formatDateTime,
  formatFileSize,
  formatMoney,
  formatMoneyShort,
  formatMonth,
  formatNumber,
  formatPercent,
  formatPercentChange,
} from "./format";

// Expected strings come from DESIGN.md (Overview, Typography, Screens).

describe("formatMoney", () => {
  test.each([
    ["design-kpi-revenue", 182_450_000, "182.450.000đ"],
    ["design-aov", 153_800, "153.800đ"],
    ["small", 950, "950đ"],
    ["zero", 0, "0đ"],
    ["negative", -41_200_000, "−41.200.000đ"],
    ["rounds-to-integer-vnd", 1234.6, "1.235đ"],
    ["null", null, "—"],
    ["undefined", undefined, "—"],
    ["nan", Number.NaN, "—"],
  ])("%s", (_id, value, expected) => {
    expect(formatMoney(value)).toBe(expected);
  });
});

describe("formatMoneyShort", () => {
  test.each([
    ["design-donut-total", 182_450_000, "182,5 triệu"],
    ["whole-million", 35_000_000, "35 triệu"],
    ["billion", 1_250_000_000, "1,3 tỷ"],
    ["thousand", 77_000, "77 nghìn"],
    ["below-thousand", 950, "950đ"],
    ["rounds-up-to-next-unit", 999_960_000, "1 tỷ"],
    ["zero", 0, "0đ"],
    ["negative", -28_400_000, "−28,4 triệu"],
    ["null", null, "—"],
  ])("%s", (_id, value, expected) => {
    expect(formatMoneyShort(value)).toBe(expected);
  });
});

describe("formatNumber", () => {
  test.each([
    ["design-orders", 1186, "1.186"],
    ["design-quantity", 2457, "2.457"],
    ["large", 1_234_567, "1.234.567"],
    ["one-decimal", 2.4, "2,4"],
    ["zero", 0, "0"],
    ["negative", -604, "−604"],
    ["null", null, "—"],
  ])("%s", (_id, value, expected) => {
    expect(formatNumber(value)).toBe(expected);
  });
});

describe("formatPercentChange", () => {
  test.each([
    ["design-up", 12.3, "+12,3%"],
    ["design-down", -2.4, "−2,4%"],
    ["keeps-one-decimal", 8, "+8,0%"],
    ["rounds", 29.17, "+29,2%"],
    ["zero", 0, "0,0%"],
    ["rounds-to-zero", -0.04, "0,0%"],
    ["large", 1250.5, "+1.250,5%"],
    ["null", null, "—"],
  ])("%s", (_id, value, expected) => {
    expect(formatPercentChange(value)).toBe(expected);
  });
});

describe("formatPercent", () => {
  test.each([
    ["design-share", 52, "52%"],
    ["decimal", 12.5, "12,5%"],
    ["zero", 0, "0%"],
    ["null", null, "—"],
  ])("%s", (_id, value, expected) => {
    expect(formatPercent(value)).toBe(expected);
  });
});

describe("formatDate", () => {
  test.each([
    ["design-date", "2026-11-15", "15/11/2026"],
    ["timestamp-in-vn-time", "2026-11-15T23:30:00+07:00", "15/11/2026"],
    ["utc-timestamp-shifts-to-vn-day", "2026-11-14T18:00:00Z", "15/11/2026"],
    ["date-object", new Date("2026-02-28T05:00:00Z"), "28/02/2026"],
    ["empty", "", "—"],
    ["invalid", "not-a-date", "—"],
    ["null", null, "—"],
  ])("%s", (_id, value, expected) => {
    expect(formatDate(value)).toBe(expected);
  });
});

describe("formatMonth", () => {
  test.each([
    ["design-month", "2026-10", "10/2026"],
    ["from-date", "2026-10-01", "10/2026"],
    ["timestamp-in-vn-time", "2026-09-30T18:00:00Z", "10/2026"],
    ["null", null, "—"],
  ])("%s", (_id, value, expected) => {
    expect(formatMonth(value)).toBe(expected);
  });
});

describe("formatDateTime", () => {
  test.each([
    ["vn-offset", "2026-10-15T14:22:00+07:00", "15/10/2026 14:22"],
    ["utc-shifts-to-vn", "2026-10-15T17:30:00Z", "16/10/2026 00:30"],
    ["date-only", "2026-10-15", "15/10/2026"],
    ["invalid", "abc", "—"],
    ["null", null, "—"],
  ])("%s", (_id, value, expected) => {
    expect(formatDateTime(value)).toBe(expected);
  });
});

describe("formatFileSize", () => {
  test.each([
    ["design-shopee", 4_404_019, "4,2 MB"],
    ["design-sql", 6_291_456, "6,0 MB"],
    ["limit", 20 * 1024 * 1024, "20,0 MB"],
    ["kilobytes", 870_400, "850 KB"],
    ["tiny", 12, "1 KB"],
    ["null", null, "—"],
    ["negative", -1, "—"],
  ])("%s", (_id, value, expected) => {
    expect(formatFileSize(value)).toBe(expected);
  });
});
