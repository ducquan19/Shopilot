import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import { server } from "@/mocks/node";
import { MOCK_OWNER, resetMockSession } from "@/mocks/session";

import { AuthForm } from "./auth-form";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function renderForm(mode: "login" | "signup") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuthForm mode={mode} />
    </QueryClientProvider>,
  );
  return client;
}

function fill(email: string, password: string) {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Mật khẩu"), { target: { value: password } });
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  resetMockSession();
  vi.clearAllMocks();
});
afterAll(() => server.close());

describe("AuthForm (F01)", () => {
  it("shows field errors without calling the API", async () => {
    renderForm("signup");
    fill("chu.shop", "1234567");
    fireEvent.click(screen.getByRole("button", { name: "Đăng ký" }));
    expect(await screen.findByText("Email không hợp lệ")).toBeInTheDocument();
    expect(screen.getByText("Mật khẩu cần ít nhất 8 ký tự")).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('shows "Email hoặc mật khẩu không đúng" on a failed sign-in', async () => {
    renderForm("login");
    fill(MOCK_OWNER.email, "sai-mat-khau");
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
    expect(await screen.findByText("Email hoặc mật khẩu không đúng")).toBeInTheDocument();
  });

  it("goes to /overview after signing in", async () => {
    renderForm("login");
    fill(MOCK_OWNER.email, MOCK_OWNER.password);
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/overview"));
  });

  it("goes to /data/upload after signing up, and reports a duplicate email", async () => {
    renderForm("signup");
    fill("moi@shopilot.test", "12345678");
    fireEvent.click(screen.getByRole("button", { name: "Đăng ký" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/data/upload"));

    fireEvent.click(screen.getByRole("button", { name: "Đăng ký" }));
    expect(await screen.findByText("Email này đã được đăng ký")).toBeInTheDocument();
  });

  // A demo user signing up from the banner must not keep seeing Shop mẫu's cached data.
  it.each(["signup", "login"] as const)(
    "drops the previous session's cached data after %s",
    async (mode) => {
      const client = renderForm(mode);
      client.setQueryData(["overview", "last_month"], { stale: "Shop mẫu" });
      fill(mode === "signup" ? "moi@cuahang.vn" : MOCK_OWNER.email, MOCK_OWNER.password);
      fireEvent.click(
        screen.getByRole("button", { name: mode === "signup" ? "Đăng ký" : "Đăng nhập" }),
      );
      await waitFor(() => expect(router.replace).toHaveBeenCalled());
      expect(client.getQueryData(["overview", "last_month"])).toBeUndefined();
    },
  );

  it("“Dùng thử ngay” signs in as a demo user and opens Tổng quan (F02)", async () => {
    renderForm("login");
    fireEvent.click(screen.getByRole("button", { name: "Dùng thử ngay" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/overview"));
  });
});
