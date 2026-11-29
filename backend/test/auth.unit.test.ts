import { describe, expect, it } from "vitest";

import type { AppConfig } from "../src/config.ts";
import { sessionCookieOptions } from "../src/routes/auth.ts";
import { hashPassword, verifyPassword } from "../src/services/passwords.ts";

const config: AppConfig = {
  PORT: 3001,
  HOST: "127.0.0.1",
  DATABASE_URL: "postgresql://unused:unused@localhost/unused",
  AI_SERVICES_URL: "http://127.0.0.1:8000",
  INTERNAL_TOKEN: "test-internal-token-that-is-long-enough",
  NODE_ENV: "test",
};

describe("password helpers", () => {
  it("hashes passwords and verifies only the original password", async () => {
    const password = "correct horse battery staple";
    const passwordHash = await hashPassword(password);

    expect(passwordHash).not.toBe(password);
    await expect(verifyPassword(passwordHash, password)).resolves.toBe(true);
    await expect(verifyPassword(passwordHash, "wrong password")).resolves.toBe(false);
  });
});

describe("session cookie options", () => {
  it("sets a seven-day HttpOnly Lax cookie and enables Secure only in production", () => {
    expect(sessionCookieOptions(config)).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: 604800,
    });
    expect(sessionCookieOptions({ ...config, NODE_ENV: "production" }).secure).toBe(true);
  });
});
