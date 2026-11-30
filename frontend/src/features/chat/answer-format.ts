import type { ValueFormat } from "@/components/charts/value-format";
import { formatDate } from "@/lib/format";

import type { Anchor, ColumnSpec, Trace } from "./chat.types";

/**
 * Splits answer text so numbers can be bold (DESIGN.md: numbers inside sentences are bold):
 * money ("182.450.000đ"), percentages ("+29,2%") and grouped numbers ("2.318").
 */
const NUMBER_TOKEN = /[+−-]?\d[\d.,]*\s?(?:đ|%)|\d{1,3}(?:\.\d{3})+(?:,\d+)?/g;

export type TextSegment = { text: string; number: boolean };

export function splitNumbers(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(NUMBER_TOKEN)) {
    const start = match.index;
    if (start > last) segments.push({ text: text.slice(last, start), number: false });
    segments.push({ text: match[0], number: true });
    last = start + match[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last), number: false });
  return segments;
}

export { formatCell, isNumericFormat } from "@/lib/format-cell";

/** Chart value format for a numeric column (defaults to number). */
export function chartFormat(format: ColumnSpec["format"] | undefined): ValueFormat {
  return format === "money" || format === "percent" ? format : "number";
}

/** "Dữ liệu đến 15/11/2026": the latest data date the answer used. */
export function dataUntil(anchor: Anchor | null | undefined): string | undefined {
  if (!anchor) return undefined;
  return `Dữ liệu đến ${formatDate(anchor.dataEndsAt ?? anchor.date)}`;
}

const ANCHOR_RULE: Record<Anchor["rule"], string> = {
  latest_data: "ngày có dữ liệu mới nhất",
  today: "hôm nay",
  explicit: "theo câu hỏi",
};

/** Props for the "Cách tính" panel (F08) from an answer's trace and anchor. */
export function calculationDetails(trace: Trace, anchor: Anchor | null | undefined) {
  return {
    periods: trace.periods.map(
      (period) => `${period.label} = ${formatDate(period.start)} – ${formatDate(period.end)}`,
    ),
    anchor: anchor ? `${formatDate(anchor.date)} (${ANCHOR_RULE[anchor.rule]})` : "—",
    metrics: trace.metrics.map((metric) => `${metric.label} — ${metric.definition}`),
    sources: trace.tables.map((table) => ({ name: table.name, columns: table.columns })),
    rules: (trace.rules ?? []).map((rule) => `${rule.subject}: ${rule.optionLabel}`),
    sql: trace.sql,
    rowCount: trace.rowCount,
  };
}
