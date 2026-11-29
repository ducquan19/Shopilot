import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";

import { DEMO_BATCH_ID, resetImportMocks } from "@/mocks/imports-handlers";
import { server } from "@/mocks/node";

import { ImportBatchView } from "./import-batch-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

function renderView(batchId = DEMO_BATCH_ID) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ImportBatchView batchId={batchId} />
    </QueryClientProvider>,
  );
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  resetImportMocks();
});
afterAll(() => server.close());

describe("Column confirmation (F04)", () => {
  it("flags the two amount candidates and enables import once one is chosen", async () => {
    renderView();
    expect(
      await screen.findByText("Có 2 cột có thể là Số tiền — hãy chọn một"),
    ).toBeInTheDocument();
    const submit = screen.getByRole("button", { name: "Xác nhận và nhập" });
    expect(submit).toBeDisabled();

    // Using "Số tiền" twice is still blocked.
    const second = screen.getByLabelText("Vai trò cho Tổng số tiền người mua thanh toán");
    fireEvent.change(second, { target: { value: "amount" } });
    expect(submit).toBeDisabled();

    fireEvent.change(second, { target: { value: "__none__" } });
    expect(screen.queryByText("Có 2 cột có thể là Số tiền — hãy chọn một")).not.toBeInTheDocument();
    expect(submit).toBeEnabled();
  });

  it("collapses a reused mapping", async () => {
    renderView();
    const tiktok = await screen.findByRole("region", { name: "TikTok Shop" });
    expect(within(tiktok).getByText("Dùng lại cách nhận dạng lần trước")).toBeInTheDocument();
    expect(within(tiktok).queryByRole("table")).not.toBeInTheDocument();
  });

  it("sends the chosen roles, then shows the report and the merge notice", async () => {
    let sent: unknown = null;
    server.events.on("request:start", async ({ request }) => {
      if (request.url.endsWith("/confirm")) sent = await request.clone().json();
    });
    renderView();
    fireEvent.change(
      await screen.findByLabelText("Vai trò cho Tổng số tiền người mua thanh toán"),
      {
        target: { value: "__none__" },
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận và nhập" }));

    expect(await screen.findByText("Nhập dữ liệu xong", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText("Có 3 nhóm sản phẩm có thể trùng")).toBeInTheDocument();
    expect(sent).toMatchObject({
      tables: expect.arrayContaining([
        expect.objectContaining({
          stagedTableId: "st-shopee",
          columns: expect.arrayContaining([
            { name: "Tổng số tiền người mua thanh toán", role: null },
          ]),
        }),
      ]),
    });
    server.events.removeAllListeners();
  });

  it("shows a not-found state for an unknown batch", async () => {
    renderView("khong-ton-tai");
    expect(await screen.findByText("Không tìm thấy lần nhập này")).toBeInTheDocument();
  });
});

describe("Product merge dialog (F05)", () => {
  it("accepts a group without a removed name", async () => {
    let accepted: unknown = null;
    server.use(
      http.post("*/api/v1/product-groups/:groupId/accept", async ({ request, params }) => {
        accepted = { groupId: params.groupId, body: await request.json() };
        return HttpResponse.json({
          id: params.groupId,
          status: "confirmed",
          displayName: "x",
          confidence: 1,
          members: [],
        });
      }),
      http.get("*/api/v1/imports/:batchId", () =>
        HttpResponse.json({
          id: DEMO_BATCH_ID,
          status: "completed",
          createdAt: "2026-11-15T09:12:00+07:00",
          fileNames: [],
          files: [],
          tables: [],
          report: { tables: [], productGroupSuggestions: 3 },
          error: null,
        }),
      ),
    );
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Xem và xác nhận" }));
    const dialog = await screen.findByRole("dialog", { name: "Ghép sản phẩm trùng tên" });
    const group = (await within(dialog).findByText("Áo khoác dù đen XL")).closest("li");
    if (!group) throw new Error("group not found");

    fireEvent.click(within(group).getByRole("button", { name: "Bỏ “áo dù đen XL” khỏi nhóm" }));
    // Two names are left, so they can no longer be removed.
    expect(
      within(group).getByRole("button", { name: "Bỏ “AO KHOAC DU NAM DEN size XL” khỏi nhóm" }),
    ).toBeDisabled();
    fireEvent.click(within(group).getByRole("button", { name: "Đồng ý" }));

    await waitFor(() =>
      expect(accepted).toEqual({ groupId: "pg-1", body: { excludeMemberIds: ["m-3"] } }),
    );
  });
});
