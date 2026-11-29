import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";

import { server } from "@/mocks/node";

import { ChatView } from "./chat-view";

const search = vi.hoisted(() => ({ q: null as string | null }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => ({ get: (key: string) => (key === "q" ? search.q : null) }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

function renderChat() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ChatView />
    </QueryClientProvider>,
  );
}

function ask(question: string) {
  fireEvent.change(screen.getByLabelText("Nhập câu hỏi về cửa hàng"), {
    target: { value: question },
  });
  fireEvent.click(screen.getByRole("button", { name: "Gửi câu hỏi" }));
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  search.q = null;
});
afterAll(() => server.close());

describe("ChatView (F07, F08)", () => {
  it("shows 4 suggested questions and asks one on click", async () => {
    renderChat();
    expect(screen.getByText("Bạn muốn biết gì về cửa hàng?")).toBeInTheDocument();
    const suggestion = await screen.findByRole("button", {
      name: "Doanh thu tháng 2 là bao nhiêu?",
    });
    expect(screen.getAllByRole("button", { name: /\?$/ })).toHaveLength(4);
    fireEvent.click(suggestion);
    expect(await screen.findByText("141.250.000đ")).toBeInTheDocument();
  });

  it("answers with bold numbers, data date, follow-ups and the calculation panel", async () => {
    renderChat();
    ask("Thang vua roi doanh thu cao hon thang 2 bao nhieu?");
    expect(screen.getByRole("status")).toHaveTextContent("Đang phân tích…");

    const amount = await screen.findByText("182.450.000đ");
    expect(amount.tagName).toBe("STRONG");
    expect(screen.getAllByText("Dữ liệu đến 15/11/2026").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "So với cùng kỳ năm ngoái?" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Xem cách tính" }));
    const panel = screen.getByRole("complementary", { name: "Cách tính" });
    expect(within(panel).getByText("tháng vừa rồi = 01/10/2026 – 31/10/2026")).toBeInTheDocument();
    expect(within(panel).getByText("15/11/2026 (ngày có dữ liệu mới nhất)")).toBeInTheDocument();
    expect(within(panel).getByText("2.318 dòng dữ liệu tham gia tính toán")).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("button", { name: "Xem dữ liệu gốc" }));
    const dialog = await screen.findByRole("dialog", { name: "Dữ liệu gốc" });
    expect(await within(dialog).findByText("SP261015001")).toBeInTheDocument();
  });

  it("shows a table for a ranking and keeps the conversation for “Thế còn quý trước?”", async () => {
    let conversations = 0;
    server.events.on("request:start", ({ request }) => {
      if (request.method === "POST" && request.url.endsWith("/api/v1/conversations"))
        conversations++;
    });
    renderChat();
    ask("Top 5 sản phẩm bán chạy quý này?");
    expect(
      await screen.findByRole("table", { name: "Top 5 sản phẩm bán chạy quý này?" }),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Nhập câu hỏi về cửa hàng")).toBeEnabled());
    ask("Thế còn quý trước?");
    expect(await screen.findByText(/Quý 3\/2026/)).toBeInTheDocument();
    expect(conversations).toBe(1);
    server.events.removeAllListeners();
  });

  it("lists the available data when nothing is found", async () => {
    renderChat();
    ask("Chi phí quảng cáo tháng 10 là bao nhiêu?");
    expect(
      await screen.findByText("Không tìm thấy thông tin này trong dữ liệu."),
    ).toBeInTheDocument();
    expect(screen.getByText("Dữ liệu hiện có:")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tải thêm dữ liệu" })).toHaveAttribute(
      "href",
      "/data/upload",
    );
  });

  it("shows “Có lỗi, vui lòng thử lại” on a failed request and retries", async () => {
    server.use(
      http.post(
        "*/api/v1/conversations/:id/messages",
        () => HttpResponse.json({ code: "INTERNAL_ERROR", message: "boom" }, { status: 500 }),
        { once: true },
      ),
    );
    renderChat();
    ask("Doanh thu tháng 2 là bao nhiêu?");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Có lỗi, vui lòng thử lại");
    expect(alert).not.toHaveTextContent("boom");
    fireEvent.click(within(alert).getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("141.250.000đ")).toBeInTheDocument();
  });

  it("prefills the question from ?q=", () => {
    search.q = "Doanh thu áo khoác tháng 12/2025 là bao nhiêu?";
    renderChat();
    expect(screen.getByLabelText("Nhập câu hỏi về cửa hàng")).toHaveValue(search.q);
  });
});
