import { ApiError } from "./api";
import { GENERIC_ERROR_MESSAGE, userMessage } from "./api-errors";

describe("userMessage (specs/domains.md §11)", () => {
  it.each([
    ["TOO_MANY_LOGIN_ATTEMPTS", "Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút."],
    ["RATE_LIMITED", "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút."],
    [
      "QUESTION_QUOTA_EXCEEDED",
      "Bạn đã dùng hết lượt hỏi hôm nay. Vui lòng quay lại vào ngày mai.",
    ],
  ])("shows the %s message without listing it as known", (code, message) => {
    expect(userMessage(new ApiError(429, { code, message }))).toBe(message);
  });

  it("keeps the generic message for other errors", () => {
    const error = new ApiError(500, { code: "INTERNAL_ERROR", message: "Stack trace…" });
    expect(userMessage(error)).toBe(GENERIC_ERROR_MESSAGE);
  });
});
