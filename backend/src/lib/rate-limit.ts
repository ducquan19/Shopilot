import type { FastifyReply, FastifyRequest } from "fastify";

/**
 * Fixed-window rate limits (specs/domains.md §11, ADR-0011). One backend process serves the
 * contest host (ADR-0008), so in-memory counters are authoritative; they reset on restart.
 */
export type RuleName =
  | "login_fail"
  | "login_ip"
  | "signup_ip"
  | "demo_ip"
  | "question_burst"
  | "question_daily"
  | "upload"
  | "api_ip";

export type LimitCode = "TOO_MANY_LOGIN_ATTEMPTS" | "RATE_LIMITED" | "QUESTION_QUOTA_EXCEEDED";

export interface Rule {
  limit: number;
  /** Window length in ms, or a calendar day in Asia/Ho_Chi_Minh. */
  window: number | "day";
  code: LimitCode;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Asia/Ho_Chi_Minh is UTC+7 all year (no DST). */
const VIETNAM_OFFSET = 7 * HOUR;

export const RULES: Record<RuleName, Rule> = {
  login_fail: { limit: 5, window: 15 * MINUTE, code: "TOO_MANY_LOGIN_ATTEMPTS" },
  login_ip: { limit: 30, window: 15 * MINUTE, code: "RATE_LIMITED" },
  signup_ip: { limit: 10, window: HOUR, code: "RATE_LIMITED" },
  demo_ip: { limit: 60, window: HOUR, code: "RATE_LIMITED" },
  question_burst: { limit: 10, window: MINUTE, code: "RATE_LIMITED" },
  question_daily: { limit: 100, window: "day", code: "QUESTION_QUOTA_EXCEEDED" },
  upload: { limit: 20, window: HOUR, code: "RATE_LIMITED" },
  api_ip: { limit: 600, window: MINUTE, code: "RATE_LIMITED" },
};

export const LIMIT_MESSAGES: Record<LimitCode, string> = {
  TOO_MANY_LOGIN_ATTEMPTS: "Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.",
  RATE_LIMITED: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
  QUESTION_QUOTA_EXCEEDED: "Bạn đã dùng hết lượt hỏi hôm nay. Vui lòng quay lại vào ngày mai.",
};

export interface Decision {
  allowed: boolean;
  retryAfterS: number;
}

interface Counter {
  windowEnd: number;
  count: number;
}

export class RateLimiter {
  private readonly counters = new Map<string, Counter>();

  private readonly rules: Record<RuleName, Rule>;
  private readonly now: () => number;

  constructor(rules: Record<RuleName, Rule> = RULES, now: () => number = Date.now) {
    this.rules = rules;
    this.now = now;
  }

  /** Count one event, then decide. */
  hit(rule: RuleName, key: string): Decision {
    const counter = this.current(rule, key);
    counter.count += 1;
    return this.decide(counter, counter.count <= this.rules[rule].limit);
  }

  /** Decide without counting: would one more event be allowed? */
  peek(rule: RuleName, key: string): Decision {
    const counter = this.current(rule, key);
    return this.decide(counter, counter.count < this.rules[rule].limit);
  }

  reset(rule: RuleName, key: string): void {
    this.counters.delete(`${rule}|${key}`);
  }

  /** Drop finished windows so memory stays bounded. */
  sweep(): void {
    const now = this.now();
    for (const [id, counter] of this.counters) {
      if (counter.windowEnd <= now) this.counters.delete(id);
    }
  }

  size(): number {
    return this.counters.size;
  }

  private current(rule: RuleName, key: string): Counter {
    const id = `${rule}|${key}`;
    const now = this.now();
    const existing = this.counters.get(id);
    if (existing && existing.windowEnd > now) return existing;
    const counter = { windowEnd: windowEnd(this.rules[rule].window, now), count: 0 };
    this.counters.set(id, counter);
    return counter;
  }

  private decide(counter: Counter, allowed: boolean): Decision {
    return {
      allowed,
      retryAfterS: Math.max(1, Math.ceil((counter.windowEnd - this.now()) / 1000)),
    };
  }
}

function windowEnd(window: number | "day", now: number): number {
  if (window === "day") {
    return Math.floor((now + VIETNAM_OFFSET) / DAY) * DAY - VIETNAM_OFFSET + DAY;
  }
  return Math.floor(now / window) * window + window;
}

const KEY_KINDS: Record<RuleName, "ip" | "workspace" | "email_ip"> = {
  login_fail: "email_ip",
  login_ip: "ip",
  signup_ip: "ip",
  demo_ip: "ip",
  question_burst: "workspace",
  question_daily: "workspace",
  upload: "workspace",
  api_ip: "ip",
};

/** 429 with `Retry-After` and the contract `Error` body; logs `rate_limit.hit`. */
export function sendTooManyRequests(
  request: FastifyRequest,
  reply: FastifyReply,
  rule: RuleName,
  decision: Decision,
): FastifyReply {
  const code = RULES[rule].code;
  request.log.info(
    { rule, key_kind: KEY_KINDS[rule], retry_after_s: decision.retryAfterS },
    "rate_limit.hit",
  );
  return reply
    .code(429)
    .header("Retry-After", String(decision.retryAfterS))
    .send({ code, message: LIMIT_MESSAGES[code] });
}
