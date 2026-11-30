import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";

import { createApiClient } from "@/lib/api";
import { resetChatMocks } from "@/mocks/chat-handlers";
import { server } from "@/mocks/node";

import { ChatView } from "./chat-view";
import { ConversationView } from "./conversation-view";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => ({ get: () => null }),
  useRouter: () => router,
}));

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function ask(question: string) {
  fireEvent.change(screen.getByLabelText("Nhập câu hỏi về cửa hàng"), {
    target: { value: question },
  });
  fireEvent.click(screen.getByRole("button", { name: "Gửi câu hỏi" }));
}

/** A conversation with one answered question, created through the mock API. */
async function seedConversation(question: string): Promise<string> {
  const api = createApiClient("http://localhost");
  const created = await api.POST("/api/v1/conversations");
  const id = created.data?.id ?? "";
  await api.POST("/api/v1/conversations/{conversationId}/messages", {
    params: { path: { conversationId: id } },
    body: { question },
  });
  return id;
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  resetChatMocks();
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});
afterAll(() => server.close());

describe("Conversation history (F11)", () => {
  it("gives a new conversation its URL and lists it named after the first question", async () => {
    renderWithClient(<ChatView />);
    ask("Doanh thu tháng 2 là bao nhiêu?");
    await screen.findByText("199.205.500đ");
    expect(window.location.pathname).toBe("/chat/conv-1");

    fireEvent.click(screen.getByRole("button", { name: "Lịch sử" }));
    const link = await screen.findByRole("link", { name: /Doanh thu tháng 2 là bao nhiêu\?/ });
    expect(link).toHaveAttribute("href", "/chat/conv-1");
    expect(link).toHaveAttribute("aria-current", "page");
  });

  it("reopens a conversation with its messages and keeps asking in it", async () => {
    const id = await seedConversation("Top 5 sản phẩm bán chạy quý này?");
    let created = 0;
    server.events.on("request:start", ({ request }) => {
      if (request.method === "POST" && request.url.endsWith("/api/v1/conversations")) created++;
    });
    renderWithClient(<ConversationView conversationId={id} />);
    expect(
      await screen.findByRole("table", { name: "Top 5 sản phẩm bán chạy quý này?" }),
    ).toBeInTheDocument();
    ask("Thế còn quý trước?");
    expect(await screen.findByText(/Quý 3\/2026/)).toBeInTheDocument();
    expect(created).toBe(0);
    server.events.removeAllListeners();
  });

  it("deletes the current conversation after confirming, then starts a new one", async () => {
    const id = await seedConversation("Doanh thu tháng 2 là bao nhiêu?");
    renderWithClient(<ConversationView conversationId={id} />);
    await screen.findByText("199.205.500đ");
    fireEvent.click(screen.getByRole("button", { name: "Lịch sử" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Xóa “Doanh thu tháng 2 là bao nhiêu?”" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Xóa cuộc trò chuyện?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/chat"));
  });

  it("“Cuộc trò chuyện mới” clears the thread", async () => {
    renderWithClient(<ChatView />);
    ask("Doanh thu tháng 2 là bao nhiêu?");
    await screen.findByText("199.205.500đ");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Cuộc trò chuyện mới" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Cuộc trò chuyện mới" }));
    expect(screen.getByText("Bạn muốn biết gì về cửa hàng?")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/chat");
  });

  it("shows a not-found state for an unknown conversation", async () => {
    renderWithClient(<ConversationView conversationId="khong-ton-tai" />);
    expect(await screen.findByText("Không tìm thấy cuộc trò chuyện này")).toBeInTheDocument();
  });
});
