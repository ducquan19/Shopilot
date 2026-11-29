import {
  AREA_LABELS,
  chatHref,
  EARLY_SIGNAL_NOTE,
  evidenceLabel,
  impactLabel,
  impactNote,
} from "./recommendation-format";
import type { Evidence, Recommendation } from "./recommendations.types";

// Expected strings come from DESIGN.md → Screens 4.

describe("evidenceLabel", () => {
  test.each<[string, Evidence, string]>([
    [
      "money",
      { label: "12/2025", value: 58_300_000, format: "money", question: "q" },
      "12/2025: 58.300.000đ",
    ],
    [
      "percent",
      { label: "Tỷ lệ đơn nhỏ", value: 38, format: "percent", question: "q" },
      "Tỷ lệ đơn nhỏ: 38%",
    ],
    [
      "negative-percent",
      { label: "Thay đổi tháng 10", value: -31, format: "percent", question: "q" },
      "Thay đổi tháng 10: −31%",
    ],
    [
      "number",
      { label: "Số đơn liên quan", value: 1186, format: "number", question: "q" },
      "Số đơn liên quan: 1.186",
    ],
  ])("%s", (_id, evidence, expected) => {
    expect(evidenceLabel(evidence)).toBe(expected);
  });
});

describe("impactLabel", () => {
  test.each([
    ["design-restock", 35_000_000, "+35.000.000đ doanh thu"],
    ["unknown", null, undefined],
    ["zero", 0, undefined],
  ])("%s", (_id, value, expected) => {
    expect(impactLabel(value)).toBe(expected);
  });
});

const recommendation = (
  impactVnd: number | null,
  confidence: Recommendation["confidence"],
): Recommendation => ({
  id: "r",
  horizon: "month",
  area: "channel",
  signal: "channel_shift",
  title: "TikTok Shop đang tăng tỷ trọng",
  finding: "",
  evidence: [],
  action: "",
  impactVnd,
  assumptions: [],
  confidence,
  feedback: null,
});

describe("impactNote", () => {
  test.each([
    ["low-without-impact", null, "low", EARLY_SIGNAL_NOTE],
    ["low-with-impact", 5_000_000, "low", undefined],
    ["medium-without-impact", null, "medium", undefined],
  ] as const)("%s", (_id, impact, confidence, expected) => {
    expect(impactNote(recommendation(impact, confidence))).toBe(expected);
  });
});

describe("AREA_LABELS", () => {
  test.each([
    ["restock", "Nhập hàng"],
    ["product", "Sản phẩm"],
    ["promotion", "Khuyến mãi"],
    ["channel", "Kênh"],
    ["customer", "Khách hàng"],
  ] as const)("%s", (area, label) => {
    expect(AREA_LABELS[area]).toBe(label);
  });
});

it("chatHref encodes the prefilled question", () => {
  expect(chatHref("Doanh thu áo khoác tháng 12/2025 là bao nhiêu?")).toBe(
    "/chat?q=Doanh%20thu%20%C3%A1o%20kho%C3%A1c%20th%C3%A1ng%2012%2F2025%20l%C3%A0%20bao%20nhi%C3%AAu%3F",
  );
});
