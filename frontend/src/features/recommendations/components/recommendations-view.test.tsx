import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";

import { server } from "@/mocks/node";
import { resetRecommendationMocks } from "@/mocks/recommendations-handlers";
import { SAMPLE_RECOMMENDATIONS } from "@/mocks/sample-recommendations";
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
  resetRecommendationMocks();
  vi.clearAllMocks();
});
afterAll(() => server.close());

describe("RecommendationsView (F10)", () => {
  it("shows this month's cards with every component and the data date", async () => {
    renderView();
    expect(screen.getByRole("tab", { name: "Tháng này" })).toHaveAttribute("aria-selected", "true");
    await screen.findByRole("heading", { name: "Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9" });
    expect(await screen.findByText("Dựa trên dữ liệu đến 14/09/2026")).toBeInTheDocument();

    const restock = card("Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9");
    expect(within(restock).getByText("Nhập hàng")).toBeInTheDocument();
    expect(within(restock).getByText("Độ tin cậy: Cao")).toBeInTheDocument();
    expect(
      within(restock).getByText(
        "Tháng 8/2026, Trà sữa trân châu (L) bán gấp 4,1 lần tháng 7 và chiếm 14,0% doanh thu.",
      ),
    ).toBeInTheDocument();
    expect(within(restock).getByText("07/2026: 14.472.000đ")).toBeInTheDocument();
    expect(within(restock).getByText("08/2026: 58.914.000đ")).toBeInTheDocument();
    expect(
      within(restock).getByText(
        "Tăng lượng Trà sữa trân châu (L) chuẩn bị mỗi ngày trong tháng 9/2026.",
      ),
    ).toBeInTheDocument();
    expect(within(restock).getByText("+44.442.000đ doanh thu")).toBeInTheDocument();

    fireEvent.click(within(restock).getByRole("button", { name: "Giả định" }));
    expect(
      within(restock).getByText("Nhu cầu tháng 9/2026 giữ mức tháng 8/2026."),
    ).toBeInTheDocument();

    const slowMover = card("Bánh mì que pate không bán được 45 ngày");
    expect(within(slowMover).getByText("Độ tin cậy: Trung bình")).toBeInTheDocument();
    expect(within(slowMover).queryByText("Tín hiệu sớm, chưa đủ để kết luận")).toBeNull();
  });

  it("marks a low-confidence card without impact as an early signal", async () => {
    server.use(
      http.get("*/api/v1/recommendations", () =>
        HttpResponse.json({
          horizon: "month",
          dataEndsAt: "2026-09-14",
          available: true,
          unavailableReason: null,
          emptyReason: null,
          items: [
            {
              id: "month-slow_mover-1",
              horizon: "month",
              area: "product",
              signal: "slow_mover",
              title: "Bánh croissant không bán được 31 ngày",
              finding:
                "Tín hiệu sớm, chưa đủ để kết luận — Bánh croissant không có đơn nào từ 15/08/2026 đến 14/09/2026.",
              evidence: [
                {
                  label: "Số ngày không bán",
                  value: 31,
                  format: "number",
                  question: "Doanh thu Bánh croissant theo tháng?",
                },
              ],
              action: "Kiểm tra món này còn trên menu không.",
              impactVnd: null,
              assumptions: [],
              confidence: "low",
              feedback: null,
            },
          ],
        }),
      ),
    );
    renderView();
    await screen.findByRole("heading", { name: "Bánh croissant không bán được 31 ngày" });
    const early = card("Bánh croissant không bán được 31 ngày");
    expect(within(early).getByText("Độ tin cậy: Thấp")).toBeInTheDocument();
    expect(within(early).getByText("Tín hiệu sớm, chưa đủ để kết luận")).toBeInTheDocument();
  });

  it("opens the chatbot with the evidence question prefilled", async () => {
    renderView();
    await screen.findByRole("heading", { name: "Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9" });
    fireEvent.click(
      within(card("Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9")).getByRole("button", {
        name: "Hỏi chatbot",
      }),
    );
    expect(router.push).toHaveBeenCalledWith(
      `/chat?q=${encodeURIComponent("Doanh thu Trà sữa trân châu (L) tháng 7/2026 là bao nhiêu?")}`,
    );
  });

  it("explains an empty horizon and links back to this month", async () => {
    // The sample's day tab has a forecast card, so an empty day tab is mocked.
    server.use(
      http.get("*/api/v1/recommendations", ({ request }) => {
        if (new URL(request.url).searchParams.get("horizon") !== "day") return undefined;
        return HttpResponse.json({
          ...SAMPLE_RECOMMENDATIONS.day,
          emptyReason: "Doanh thu và đơn hàng 7 ngày gần nhất chưa có thay đổi đáng chú ý.",
          items: [],
        });
      }),
    );
    renderView();
    await screen.findByRole("heading", { name: "Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9" });
    openTab("Hôm nay");
    expect(await screen.findByText("Chưa phát hiện điểm cần chú ý")).toBeInTheDocument();
    expect(
      screen.getByText("Doanh thu và đơn hàng 7 ngày gần nhất chưa có thay đổi đáng chú ý."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Xem đề xuất Tháng này" }));
    expect(
      await screen.findByRole("heading", {
        name: "Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9",
      }),
    ).toBeInTheDocument();
  });

  it("explains a forecast card in plain words, with technical details on demand", async () => {
    renderView();
    const forecast = card(
      (await screen.findByRole("heading", { name: /^Dự báo doanh thu 28 ngày tới/ })).textContent ??
        "",
    );
    expect(within(forecast).getByText("Cách tính")).toBeInTheDocument();
    expect(within(forecast).getByText("Dự báo dựa trên lịch sử bán hàng")).toBeInTheDocument();
    expect(
      within(forecast).getByText(/^Đã thử dự báo lại 4 lần cho 28 ngày gần đây/),
    ).toBeInTheDocument();
    // Technical terms stay hidden until asked for.
    expect(within(forecast).queryByText(/Holt–Winters/)).not.toBeInTheDocument();
    const toggle = within(forecast).getByRole("button", { name: "Chi tiết kỹ thuật" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(within(forecast).getByText(/Holt–Winters.*rolling-origin.*MASE/)).toBeInTheDocument();
    // Rule cards have no "Cách tính" section.
    const restock = card("Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9");
    expect(within(restock).queryByText("Cách tính")).not.toBeInTheDocument();
  });

  it("explains why the year tab is unavailable", async () => {
    server.use(
      http.get("*/api/v1/recommendations", () =>
        HttpResponse.json({
          horizon: "year",
          dataEndsAt: "2026-09-14",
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
      await screen.findByRole("heading", {
        name: "Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9",
      }),
    ).toBeInTheDocument();
  });

  it("hides a card marked “Không phù hợp” and keeps it hidden after a reload (F12)", async () => {
    const sent: unknown[] = [];
    server.events.on("request:start", async ({ request }) => {
      if (request.method === "PUT") sent.push(await request.clone().json());
    });
    renderView();
    const title = "Tỷ trọng Cửa hàng đang giảm";
    await screen.findByRole("heading", { name: title });
    fireEvent.click(within(card(title)).getByRole("button", { name: "Không phù hợp" }));
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: title })).not.toBeInTheDocument(),
    );
    expect(sent).toEqual([{ value: "not_relevant" }]);
    server.events.removeAllListeners();

    // A new page load asks the API again: the card stays hidden.
    cleanup();
    renderView();
    await screen.findByRole("heading", { name: "Dồn khuyến mãi vào ngày bán chậm" });
    expect(screen.queryByRole("heading", { name: title })).not.toBeInTheDocument();
  });

  it("marks a card “Hữu ích” (F12)", async () => {
    renderView();
    const title = "Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9";
    await screen.findByRole("heading", { name: title });
    const useful = within(card(title)).getByRole("button", { name: "Hữu ích" });
    expect(useful).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(useful);
    await waitFor(() =>
      expect(within(card(title)).getByRole("button", { name: "Hữu ích" })).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );
  });

  it("brings the card back when saving the feedback fails", async () => {
    server.use(
      http.put("*/api/v1/recommendations/:id/feedback", () =>
        HttpResponse.json({ code: "INTERNAL_ERROR", message: "x" }, { status: 500 }),
      ),
    );
    renderView();
    const title = "Tỷ trọng Cửa hàng đang giảm";
    await screen.findByRole("heading", { name: title });
    fireEvent.click(within(card(title)).getByRole("button", { name: "Không phù hợp" }));
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
  });
  describe("Xuất PDF (F14)", () => {
    function report(): HTMLElement {
      return screen.getByRole("document", { name: "Báo cáo đề xuất chiến lược kinh doanh" });
    }

    it("prints every horizon on the light theme, then restores the page", async () => {
      document.documentElement.dataset.theme = "dark";
      document.title = "Đề xuất · Shopilot";
      let printedTheme: string | undefined;
      let printedTitle = "";
      const print = vi.spyOn(window, "print").mockImplementation(() => {
        printedTheme = document.documentElement.dataset.theme;
        printedTitle = document.title;
      });
      renderView();

      const button = screen.getByRole("button", { name: "Xuất PDF" });
      await waitFor(() => expect(button).toBeEnabled());
      fireEvent.click(button);

      expect(print).toHaveBeenCalledTimes(1);
      expect(printedTheme).toBe("light");
      expect(printedTitle).toMatch(/^Bao-cao-de-xuat-\d{2}-\d{2}-\d{4}$/);
      const doc = report();
      expect(within(doc).getByText("Dữ liệu đến").nextElementSibling).toHaveTextContent(
        "14/09/2026",
      );
      for (const label of ["Hôm nay", "Tháng này", "Năm nay"]) {
        expect(within(doc).getByRole("region", { name: label })).toBeInTheDocument();
      }
      const month = within(doc).getByRole("region", { name: "Tháng này" });
      expect(
        within(month).getByRole("heading", {
          name: /^\d{2} Chuẩn bị thêm Trà sữa trân châu \(L\) cho tháng 9$/,
        }),
      ).toBeInTheDocument();
      const restock = within(month)
        .getByRole("heading", { name: /Chuẩn bị thêm Trà sữa trân châu \(L\)/ })
        .closest("article");
      if (!restock) throw new Error("restock item not found");
      expect(within(restock).getByText("07/2026: 14.472.000đ")).toBeInTheDocument();
      expect(within(restock).getByText("+44.442.000đ doanh thu")).toBeInTheDocument();
      // Assumptions are folded away on screen but always printed.
      expect(
        within(restock).getByText("Nhu cầu tháng 9/2026 giữ mức tháng 8/2026."),
      ).toBeInTheDocument();
      // The cover lists every recommendation with its estimated impact.
      const summary = within(doc).getByRole("region", { name: "Tóm tắt" });
      expect(within(summary).getByText("Tháng này · 10 đề xuất")).toBeInTheDocument();
      expect(
        within(summary).getByText("Chuẩn bị thêm Trà sữa trân châu (L) cho tháng 9"),
      ).toBeInTheDocument();
      expect(within(summary).getByText("+44.442.000đ")).toBeInTheDocument();
      // No screen-only controls on paper.
      expect(within(doc).queryByRole("button")).toBeNull();

      fireEvent(window, new Event("afterprint"));
      await waitFor(() => expect(screen.queryByRole("document")).toBeNull());
      expect(document.documentElement.dataset.theme).toBe("dark");
      expect(document.title).toBe("Đề xuất · Shopilot");
      print.mockRestore();
    });

    it("prints the reasons when a workspace has no recommendations", async () => {
      startSession({ ...demoMe, workspace: { ...demoMe.workspace, isEmpty: true } });
      const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
      renderView();

      const button = screen.getByRole("button", { name: "Xuất PDF" });
      await waitFor(() => expect(button).toBeEnabled());
      fireEvent.click(button);

      const doc = report();
      expect(
        within(within(doc).getByRole("region", { name: "Năm nay" })).getByText(
          "Cần ít nhất 12 tháng dữ liệu để so sánh với cùng kỳ năm ngoái.",
        ),
      ).toBeInTheDocument();
      expect(
        within(within(doc).getByRole("region", { name: "Tháng này" })).getByText(
          "Chưa phát hiện điểm cần chú ý: Chưa có dữ liệu. Tải file bán hàng để nhận đề xuất.",
        ),
      ).toBeInTheDocument();
      fireEvent(window, new Event("afterprint"));
      print.mockRestore();
    });

    it("stays disabled until every horizon has loaded", () => {
      renderView();
      expect(screen.getByRole("button", { name: "Xuất PDF" })).toBeDisabled();
    });
  });
});
