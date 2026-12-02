import { describe, expect, it } from "vitest";

import { LIMIT_MESSAGES, RateLimiter, RULES, type RuleName } from "../src/lib/rate-limit.ts";

/** 2026-12-02T10:00:00+07:00 */
const START = Date.parse("2026-12-02T10:00:00+07:00");

function clock(at = START): { now: () => number; set: (value: number) => void } {
  let current = at;
  return {
    now: () => current,
    set: (value) => {
      current = value;
    },
  };
}

describe("RULES (specs/domains.md §11)", () => {
  it("matches the spec table", () => {
    expect(RULES).toEqual({
      login_fail: { limit: 5, window: 15 * 60_000, code: "TOO_MANY_LOGIN_ATTEMPTS" },
      login_ip: { limit: 30, window: 15 * 60_000, code: "RATE_LIMITED" },
      signup_ip: { limit: 60, window: 3_600_000, code: "RATE_LIMITED" },
      demo_ip: { limit: 60, window: 3_600_000, code: "RATE_LIMITED" },
      question_burst: { limit: 10, window: 60_000, code: "RATE_LIMITED" },
      question_daily: { limit: 100, window: "day", code: "QUESTION_QUOTA_EXCEEDED" },
      upload: { limit: 20, window: 3_600_000, code: "RATE_LIMITED" },
      api_ip: { limit: 600, window: 60_000, code: "RATE_LIMITED" },
    });
  });

  it("has the literal Vietnamese messages", () => {
    expect(LIMIT_MESSAGES).toEqual({
      TOO_MANY_LOGIN_ATTEMPTS: "Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.",
      RATE_LIMITED: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
      QUESTION_QUOTA_EXCEEDED: "Bạn đã dùng hết lượt hỏi hôm nay. Vui lòng quay lại vào ngày mai.",
    });
  });
});

describe("RateLimiter", () => {
  it.each(Object.entries(RULES) as Array<[RuleName, (typeof RULES)[RuleName]]>)(
    "%s allows exactly its limit",
    (rule, { limit }) => {
      const limiter = new RateLimiter(RULES, clock().now);
      for (let index = 0; index < limit; index += 1) {
        expect(limiter.hit(rule, "k").allowed).toBe(true);
      }
      const denied = limiter.hit(rule, "k");
      expect(denied.allowed).toBe(false);
      expect(denied.retryAfterS).toBeGreaterThan(0);
    },
  );

  it("keeps keys apart", () => {
    const limiter = new RateLimiter(RULES, clock().now);
    for (let index = 0; index < 10; index += 1) limiter.hit("question_burst", "a");
    expect(limiter.hit("question_burst", "a").allowed).toBe(false);
    expect(limiter.hit("question_burst", "b").allowed).toBe(true);
  });

  it("resets a fixed window after it ends", () => {
    const time = clock();
    const limiter = new RateLimiter(RULES, time.now);
    for (let index = 0; index < 11; index += 1) limiter.hit("question_burst", "k");
    expect(limiter.peek("question_burst", "k").allowed).toBe(false);
    time.set(START + 60_000);
    expect(limiter.hit("question_burst", "k").allowed).toBe(true);
  });

  it("resets the daily window at 00:00 Asia/Ho_Chi_Minh", () => {
    const time = clock(Date.parse("2026-12-02T23:59:00+07:00"));
    const limiter = new RateLimiter(RULES, time.now);
    for (let index = 0; index < 100; index += 1) limiter.hit("question_daily", "w");
    const denied = limiter.hit("question_daily", "w");
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterS).toBe(60);
    time.set(Date.parse("2026-12-03T00:00:01+07:00"));
    expect(limiter.hit("question_daily", "w").allowed).toBe(true);
  });

  it("peek does not count and reset clears", () => {
    const limiter = new RateLimiter(RULES, clock().now);
    for (let index = 0; index < 4; index += 1) limiter.hit("login_fail", "k");
    expect(limiter.peek("login_fail", "k").allowed).toBe(true);
    expect(limiter.peek("login_fail", "k").allowed).toBe(true);
    limiter.hit("login_fail", "k");
    expect(limiter.peek("login_fail", "k").allowed).toBe(false);
    limiter.reset("login_fail", "k");
    expect(limiter.peek("login_fail", "k").allowed).toBe(true);
  });

  it("sweep removes expired windows", () => {
    const time = clock();
    const limiter = new RateLimiter(RULES, time.now);
    limiter.hit("question_burst", "a");
    limiter.hit("upload", "b");
    expect(limiter.size()).toBe(2);
    time.set(START + 61_000);
    limiter.sweep();
    expect(limiter.size()).toBe(1);
  });
});
