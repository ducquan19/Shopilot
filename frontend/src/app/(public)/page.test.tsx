import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import { server } from "@/mocks/node";
import { currentSession, resetMockSession } from "@/mocks/session";

import HomePage from "./page";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  resetMockSession();
  vi.clearAllMocks();
});
afterAll(() => server.close());

function renderHome() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HomePage />
    </QueryClientProvider>,
  );
}

describe("Trang chủ (F02, DESIGN.md → Screens 1)", () => {
  it("shows the hero, benefits and how it works", () => {
    renderHome();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Nhà phân tích dữ liệu riêng cho cửa hàng của bạn",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Không cần đăng ký · Có sẵn dữ liệu mẫu")).toBeInTheDocument();
    for (const title of ["Hỏi như nói chuyện", "Số liệu kiểm chứng được", "Gợi ý chiến lược"]) {
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "Đăng nhập" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: "Đăng ký" })).toHaveAttribute("href", "/signup");
  });

  it("“Dùng thử ngay” starts a demo session and goes to Tổng quan", async () => {
    renderHome();
    fireEvent.click(screen.getByRole("button", { name: "Dùng thử ngay" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/overview"));
    expect(currentSession()?.user.role).toBe("demo");
  });
});
