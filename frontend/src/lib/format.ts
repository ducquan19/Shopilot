/**
 * Vietnamese number and date formats from DESIGN.md (`182.450.000đ`, `182,5 triệu`, `+12,3%`,
 * `15/11/2026`). Every component formats values through these functions; never format inline.
 * Money is integer VND; dates use the Asia/Ho_Chi_Minh time zone.
 */

/** Shown when a value is missing. */
export const EMPTY_VALUE = "—";
/** Typographic minus sign used for negative values ("−2,4%"). */
export const MINUS = "−";

const TIME_ZONE = "Asia/Ho_Chi_Minh";

type Maybe<T> = T | null | undefined;

function isNumber(value: Maybe<number>): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function groupThousands(integer: number): string {
  return Math.trunc(integer)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function sign(value: number): string {
  return value < 0 ? MINUS : "";
}

/** Formats a non-negative number of tenths as "182,5" (or "35" when the decimal is 0). */
function formatTenths(tenths: number, keepZeroDecimal: boolean): string {
  const integer = Math.floor(tenths / 10);
  const decimal = tenths % 10;
  if (decimal === 0 && !keepZeroDecimal) return groupThousands(integer);
  return `${groupThousands(integer)},${decimal}`;
}

/** 182450000 → "182.450.000đ" */
export function formatMoney(value: Maybe<number>): string {
  if (!isNumber(value)) return EMPTY_VALUE;
  const rounded = Math.round(value);
  return `${sign(rounded)}${groupThousands(Math.abs(rounded))}đ`;
}

const SHORT_UNITS = [
  { size: 1_000_000_000, label: "tỷ" },
  { size: 1_000_000, label: "triệu" },
  { size: 1_000, label: "nghìn" },
] as const;

/** 182450000 → "182,5 triệu"; 35000000 → "35 triệu"; below 1.000 → "950đ". */
export function formatMoneyShort(value: Maybe<number>): string {
  if (!isNumber(value)) return EMPTY_VALUE;
  const abs = Math.abs(value);
  for (const [index, unit] of SHORT_UNITS.entries()) {
    if (abs < unit.size) continue;
    const tenths = Math.round(abs / (unit.size / 10));
    // Rounding may reach the next unit (999.960.000 → "1 tỷ").
    const larger = SHORT_UNITS[index - 1];
    if (larger && tenths >= (larger.size / unit.size) * 10) {
      return `${sign(value)}${formatTenths(Math.round(abs / (larger.size / 10)), false)} ${larger.label}`;
    }
    return `${sign(value)}${formatTenths(tenths, false)} ${unit.label}`;
  }
  return formatMoney(value);
}

/** 1186 → "1.186"; 2.4 → "2,4" (at most one decimal). */
export function formatNumber(value: Maybe<number>): string {
  if (!isNumber(value)) return EMPTY_VALUE;
  const tenths = Math.round(Math.abs(value) * 10);
  if (tenths === 0) return "0";
  return `${sign(value)}${formatTenths(tenths, false)}`;
}

/** Change in percent, where 12.3 means 12.3%: → "+12,3%", "−2,4%", "0,0%". */
export function formatPercentChange(value: Maybe<number>): string {
  if (!isNumber(value)) return EMPTY_VALUE;
  const tenths = Math.round(Math.abs(value) * 10);
  if (tenths === 0) return "0,0%";
  return `${value > 0 ? "+" : MINUS}${formatTenths(tenths, true)}%`;
}

/** Share in percent: 52 → "52%", 12.5 → "12,5%". */
export function formatPercent(value: Maybe<number>): string {
  if (!isNumber(value)) return EMPTY_VALUE;
  return `${formatNumber(value)}%`;
}

type DateInput = Maybe<string | Date>;

const DATE_ONLY = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/;

function toParts(input: DateInput): { day: string; month: string; year: string } | null {
  if (input === null || input === undefined || input === "") return null;
  if (typeof input === "string") {
    // Calendar dates ("2026-11-15", "2026-10") carry no time zone; never shift them.
    const match = DATE_ONLY.exec(input);
    if (match) {
      const [, year = "", month = "", day = "01"] = match;
      return { day, month, year };
    }
  }
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return { day: get("day"), month: get("month"), year: get("year") };
}

/** "2026-11-15" or a timestamp → "15/11/2026" (Asia/Ho_Chi_Minh). */
export function formatDate(input: DateInput): string {
  const parts = toParts(input);
  return parts ? `${parts.day}/${parts.month}/${parts.year}` : EMPTY_VALUE;
}

/** "2026-10", "2026-10-01" or a timestamp → "10/2026". */
export function formatMonth(input: DateInput): string {
  const parts = toParts(input);
  return parts ? `${parts.month}/${parts.year}` : EMPTY_VALUE;
}

/** Timestamp → "15/11/2026 14:22" (Asia/Ho_Chi_Minh). */
export function formatDateTime(input: DateInput): string {
  if (input === null || input === undefined || input === "") return EMPTY_VALUE;
  if (typeof input === "string" && DATE_ONLY.test(input)) return formatDate(input);
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return EMPTY_VALUE;
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return `${formatDate(date)} ${time}`;
}

const KB = 1024;
const MB = 1024 * 1024;

/** File size: 4404019 → "4,2 MB"; 870400 → "850 KB"; below 1 KB → "1 KB". */
export function formatFileSize(bytes: Maybe<number>): string {
  if (!isNumber(bytes) || bytes < 0) return EMPTY_VALUE;
  if (bytes >= MB) return `${formatTenths(Math.round(bytes / (MB / 10)), true)} MB`;
  return `${groupThousands(Math.max(1, Math.round(bytes / KB)))} KB`;
}
