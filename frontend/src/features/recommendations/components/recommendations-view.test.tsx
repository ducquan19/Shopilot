import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";

import { server } from "@/mocks/node";
import { demoMe, resetMockSession, startSession } from "@/mocks/session";

import { RecommendationsView } from "./recommendations-view";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function renderView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RecommendationsView />
    </QueryClientProvider>,
  );
}

/** Radix tabs switch on mousedown. */
function openTab(name: string) {
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0, ctrlKey: false });
}

function card(title: string): HTMLElement {
  const article = screen.getByRole("heading", { name: title }).closest("article");
  if (!article) throw new Error(`card ${title} not found`);
  return article;
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => startSession(demoMe));
afterEach(() => {
  server.resetHandlers();
  resetMockSession();
  vi.clearAllMocks();
});
afterAll(() => server.close());

describe("RecommendationsView (F10)", () => {
  it("shows this month's cards with every component and the data date", async () => {
    renderView();
    expect(screen.getByRole("tab", { name: "Tháng này" })).toHaveAttribute("aria-selected", "true");
    await screen.findByRole("heading", { name: "Nhập thêm áo khoác trước 10/12" });
    expect(await screen.findByText("Dựa trên dữ liệu đến 15/11/2026")).toBeInTheDocument();

    const restock = card("Nhập thêm áo khoác trước 10/12");
    expect(within(restock).getByText("Nhập hàng")).toBeInTheDocument();
    expect(within(restock).getByText("Độ tin cậy: Cao")).toBeInTheDocument();
    expect(
      within(restock).getByText("Tháng 12/2025, nhóm áo khoác bán gấp 2,4 lần trung bình tháng."),
    ).toBeInTheDocument();
    expect(within(restock).getByText("12/2025: 58.300.000đ")).toBeInTheDocument();
    expect(within(restock).getByText("Trung bình tháng: 24.100.000đ")).toBeInTheDocument();
    expect(
      within(restock).getByText("Nhập thêm khoảng 300 áo khoác, hoàn tất trước 10/12/2026."),
    ).toBeInTheDocument();
    expect(within(restock).getByText("+35.000.000đ doanh thu")).toBeInTheDocument();

    fireEvent.click(within(restock).getByRole("button", { name: "Giả định" }));
    expect(
      within(restock).getByText("Nhu cầu tháng 12/2026 tương tự tháng 12/2025."),
    ).toBeInTheDocument();

    const channel = card("TikTok Shop đang tăng tỷ trọng");
    expect(within(channel).getByText("Độ tin cậy: Thấp")).toBeInTheDocument();
    expect(within(channel).getByText("Tín hiệu sớm, chưa đủ để kết luận")).toBeInTheDocument();
  });

  it("opens the chatbot with the evidence question prefilled", async () => {
    renderView();
    await screen.findByRole("heading", { name: "Nhập thêm áo khoác trước 10/12" });
    fireEvent.click(
      within(card("Nhập thêm áo khoác trước 10/12")).getByRole("button", { name: "Hỏi chatbot" }),
    );
    expect(router.push).toHaveBeenCalledWith(
      `/chat?q=${encodeURIComponent("Doanh thu áo khoác tháng 12/2025 là bao nhiêu?")}`,
    );
  });

  it("explains an empty horizon and links back to this month", async () => {
    renderView();
    await screen.findByRole("heading", { name: "Nhập thêm áo khoác trước 10/12" });
    openTab("Hôm nay");
    expect(await screen.findByText("Chưa phát hiện điểm cần chú ý")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Các chỉ số doanh thu và đơn hàng hôm nay đang ổn định so với mức trung bình gần đây.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Xem đề xuất Tháng này" }));
    expect(
      await screen.findByRole("heading", { name: "Nhập thêm áo khoác trước 10/12" }),
    ).toBeInTheDocument();
  });

  it("explains why the year tab is unavailable", async () => {
    server.use(
      http.get("*/api/v1/recommendations", () =>
        HttpResponse.json({
          horizon: "year",
          dataEndsAt: "2026-11-15",
          available: false,
          unavailableReason: null,
          emptyReason: null,
          items: [],
        }),
      ),
    );
    renderView();
    openTab("Năm nay");
    expect(await screen.findByText("Cần ít nhất 12 tháng dữ liệu")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Dữ liệu hiện có chưa đủ 12 tháng hoàn chỉnh để phân tích xu hướng theo năm.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tải thêm dữ liệu" })).toHaveAttribute(
      "href",
      "/data/upload",
    );
  });

  it("shows “Có lỗi, vui lòng thử lại” and retries", async () => {
    let calls = 0;
    server.use(
      http.get("*/api/v1/recommendations", () => {
        calls += 1;
        return calls === 1 ? HttpResponse.text("boom", { status: 500 }) : undefined;
      }),
    );
    renderView();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Có lỗi, vui lòng thử lại");
    expect(alert).not.toHaveTextContent("boom");
    fireEvent.click(within(alert).getByRole("button", { name: "Thử lại" }));
    expect(
      await screen.findByRole("heading", { name: "Nhập thêm áo khoác trước 10/12" }),
    ).toBeInTheDocument();
  });
});
