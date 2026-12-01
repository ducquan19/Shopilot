import { formatMoney, formatNumber, formatPercent } from "@/lib/format";

import type { Evidence, Horizon, Recommendation } from "./recommendations.types";

/** Tabs on "Đề xuất" (F10, DESIGN.md → Screens 4). */
export const HORIZON_OPTIONS: readonly { value: Horizon; label: string }[] = [
  { value: "day", label: "Hôm nay" },
  { value: "month", label: "Tháng này" },
  { value: "year", label: "Năm nay" },
];

export const DEFAULT_HORIZON: Horizon = "month";

/** Area chip text (DESIGN.md → Screens 4: "Nhập hàng", "Sản phẩm", "Khuyến mãi", "Kênh"). */
export const AREA_LABELS: Record<Recommendation["area"], string> = {
  product: "Sản phẩm",
  restock: "Nhập hàng",
  promotion: "Khuyến mãi",
  channel: "Kênh",
  customer: "Khách hàng",
};

/** Early-signal note for low confidence (`specs/domains.md` §9). */
export const EARLY_SIGNAL_NOTE = "Tín hiệu sớm, chưa đủ để kết luận";

/** Stat pill: "12/2025: 58.300.000đ", "Tỷ lệ đơn nhỏ: 38%". */
export function evidenceLabel(evidence: Evidence): string {
  const value =
    evidence.format === "money"
      ? formatMoney(evidence.value)
      : evidence.format === "percent"
        ? formatPercent(evidence.value)
        : formatNumber(evidence.value);
  return `${evidence.label}: ${value}`;
}

/** "+35.000.000đ doanh thu"; nothing when the impact is unknown or not positive. */
export function impactLabel(impactVnd: number | null): string | undefined {
  return impactVnd !== null && impactVnd > 0 ? `+${formatMoney(impactVnd)} doanh thu` : undefined;
}

/** Shown in place of the impact when there is none and the signal is early. */
export function impactNote(recommendation: Recommendation): string | undefined {
  return impactLabel(recommendation.impactVnd) === undefined && recommendation.confidence === "low"
    ? EARLY_SIGNAL_NOTE
    : undefined;
}

/** "Hỏi chatbot": opens the chatbot with the related question prefilled. */
export function chatHref(question: string): string {
  return `/chat?q=${encodeURIComponent(question)}`;
}
