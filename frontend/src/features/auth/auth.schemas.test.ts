import { loginSchema, signupSchema } from "./auth.schemas";

function firstError(schema: typeof loginSchema | typeof signupSchema, value: unknown) {
  const result = schema.safeParse(value);
  return result.success ? null : (result.error.issues[0]?.message ?? null);
}

describe("signupSchema (F01)", () => {
  test.each([
    ["valid", { email: "chu.shop@example.com", password: "12345678" }, null],
    ["trims-email", { email: "  chu.shop@example.com ", password: "12345678" }, null],
    ["empty-email", { email: "", password: "12345678" }, "Vui lòng nhập email"],
    ["invalid-email", { email: "chu.shop", password: "12345678" }, "Email không hợp lệ"],
    ["password-7-chars", { email: "a@b.vn", password: "1234567" }, "Mật khẩu cần ít nhất 8 ký tự"],
    ["password-8-chars", { email: "a@b.vn", password: "12345678" }, null],
    [
      "password-too-long",
      { email: "a@b.vn", password: "x".repeat(129) },
      "Mật khẩu tối đa 128 ký tự",
    ],
  ])("%s", (_id, value, expected) => {
    expect(firstError(signupSchema, value)).toBe(expected);
  });
});

describe("loginSchema", () => {
  test.each([
    ["valid-short-password", { email: "a@b.vn", password: "123" }, null],
    ["empty-password", { email: "a@b.vn", password: "" }, "Vui lòng nhập mật khẩu"],
    ["invalid-email", { email: "a@", password: "12345678" }, "Email không hợp lệ"],
  ])("%s", (_id, value, expected) => {
    expect(firstError(loginSchema, value)).toBe(expected);
  });
});
