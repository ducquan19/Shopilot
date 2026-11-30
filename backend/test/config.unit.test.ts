import { describe, expect, it } from "vitest";

import { loadConfig } from "../src/config.ts";

const base = {
  DATABASE_URL: "postgresql://user:pass@localhost:5433/shopilot",
  INTERNAL_TOKEN: "test-internal-token-that-is-long-enough",
};

describe("loadConfig", () => {
  it("treats empty demo account variables as not set", () => {
    const config = loadConfig({ ...base, DEMO_EMAIL: "", DEMO_PASSWORD: "" });
    expect(config.DEMO_EMAIL).toBeUndefined();
    expect(config.DEMO_PASSWORD).toBeUndefined();
  });

  it("reads the fixed demo account", () => {
    const config = loadConfig({
      ...base,
      DEMO_EMAIL: "demo@shopilot.vn",
      DEMO_PASSWORD: "12345678",
    });
    expect(config.DEMO_EMAIL).toBe("demo@shopilot.vn");
  });

  it("rejects an invalid demo email", () => {
    expect(() => loadConfig({ ...base, DEMO_EMAIL: "not-an-email" })).toThrow();
  });
});
