import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";

import { DEMO_BATCH_ID, POS_BATCH_ID, resetImportMocks } from "@/mocks/imports-handlers";
import { server } from "@/mocks/node";
import { resetRulesMocks } from "@/mocks/rules-handlers";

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
  server.events.removeAllListeners();
  resetImportMocks();
  resetRulesMocks();
});
afterAll(() => server.close());

describe("Column confirmation (F04)", () => {
  it("flags the two time candidates and enables import once one is chosen", async () => {
    renderView();
    expect(
      await screen.findByText("Có 2 cột có thể là Thời điểm — hãy chọn một"),
    ).toBeInTheDocument();
    const submit = screen.getByRole("button", { name: "Xác nhận và nhập" });
    expect(submit).toBeDisabled();

    // Using "Thời điểm" twice is still blocked.
    const second = screen.getByLabelText("Vai trò cho Thời gian tạo");
    fireEvent.change(second, { target: { value: "event_time" } });
    expect(submit).toBeDisabled();

    fireEvent.change(second, { target: { value: "__none__" } });
    expect(
      screen.queryByText("Có 2 cột có thể là Thời điểm — hãy chọn một"),
    ).not.toBeInTheDocument();
    expect(submit).toBeEnabled();
  });

  it("collapses a reused mapping", async () => {
    renderView();
    const lines = await screen.findByRole("region", { name: "Cửa hàng - DanhSachHoaDonChiTiet" });
    expect(within(lines).getByText("Dùng lại cách nhận dạng lần trước")).toBeInTheDocument();
    expect(within(lines).queryByRole("table")).not.toBeInTheDocument();
  });

  it("sends the chosen roles, then shows the report and the merge notice", async () => {
    let sent: unknown = null;
    server.events.on("request:start", async ({ request }) => {
      if (request.url.endsWith("/confirm")) sent = await request.clone().json();
    });
    renderView();
    fireEvent.change(await screen.findByLabelText("Vai trò cho Thời gian tạo"), {
      target: { value: "__none__" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận và nhập" }));

    expect(await screen.findByText("Nhập dữ liệu xong", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText("Có 12 nhóm sản phẩm có thể trùng")).toBeInTheDocument();
    expect(sent).toMatchObject({
      tables: expect.arrayContaining([
        expect.objectContaining({
          stagedTableId: "st-hoadon",
          columns: expect.arrayContaining([{ name: "Thời gian tạo", role: null }]),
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
          createdAt: "2026-09-15T09:12:00+07:00",
          fileNames: [],
          files: [],
          tables: [],
          questions: [],
          report: { tables: [], productGroupSuggestions: 3 },
          error: null,
        }),
      ),
    );
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Xem và xác nhận" }));
    const dialog = await screen.findByRole("dialog", { name: "Ghép sản phẩm trùng tên" });
    const heading = await within(dialog).findByRole("heading", { name: "Hồng trà sữa (M)" });
    const group = heading.closest("li");
    if (!group) throw new Error("group not found");

    fireEvent.click(within(group).getByRole("button", { name: "Bỏ “Hong tra sua (M)” khỏi nhóm" }));
    fireEvent.click(within(group).getByRole("button", { name: "Bỏ “Hồng Trà Sữa (m)” khỏi nhóm" }));
    // Two names are left, so they can no longer be removed.
    expect(
      within(group).getByRole("button", { name: "Bỏ “HỒNG TRÀ SỮA (M)” khỏi nhóm" }),
    ).toBeDisabled();
    fireEvent.click(within(group).getByRole("button", { name: "Đồng ý" }));

    await waitFor(() =>
      expect(accepted).toEqual({ groupId: "pg-2", body: { excludeMemberIds: ["m-6", "m-5"] } }),
    );
  });
});

describe("Uploaded files (F03)", () => {
  it("keeps files the server rejected visible while the others continue", async () => {
    server.use(
      http.get("*/api/v1/imports/:batchId", () =>
        HttpResponse.json({
          id: DEMO_BATCH_ID,
          status: "completed",
          createdAt: "2026-09-15T09:12:00+07:00",
          fileNames: ["don-hang-shopee-T10.xlsx", "backup.sql"],
          files: [
            {
              fileName: "don-hang-shopee-T10.xlsx",
              sourceName: "Shopee",
              sizeBytes: 4_404_019,
              status: "accepted",
              error: null,
            },
            {
              fileName: "backup.sql",
              sourceName: "backup",
              sizeBytes: 6_291_456,
              status: "rejected",
              error: "File SQL chỉ được chứa CREATE TABLE và INSERT",
            },
          ],
          tables: [],
          questions: [],
          report: { tables: [], productGroupSuggestions: 0 },
          error: null,
        }),
      ),
    );
    renderView();
    const files = await screen.findByRole("region", { name: "File đã tải lên" });
    const rows = within(files).getAllByRole("row");
    expect(within(rows[1] as HTMLElement).getByText("Đã đọc")).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText("4,2 MB")).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText("Bị từ chối")).toBeInTheDocument();
    expect(
      within(rows[2] as HTMLElement).getByText("File SQL chỉ được chứa CREATE TABLE và INSERT"),
    ).toBeInTheDocument();
    expect(screen.getByText("Nhập dữ liệu xong")).toBeInTheDocument();
  });
});

describe("Data questions (F04, domains §4.1)", () => {
  const GAP = "7.947 đơn có thêm 15.000đ không thuộc món nào. Khoản này là gì?";

  function captureConfirm() {
    const sent: unknown[] = [];
    server.events.on("request:start", async ({ request }) => {
      if (request.url.endsWith("/confirm")) sent.push(await request.clone().json());
    });
    return sent;
  }

  /** Picks the first option of every unanswered question. */
  function answerAll() {
    for (const group of screen.getAllByRole("radiogroup")) {
      const radios = within(group).getAllByRole("radio");
      if (!radios.some((radio) => (radio as HTMLInputElement).checked)) {
        fireEvent.click(radios[0] as HTMLElement);
      }
    }
  }

  it("lists each question with affected rows, at most 5 examples and its options", async () => {
    renderView(POS_BATCH_ID);
    expect(await screen.findByRole("heading", { name: "Câu hỏi về dữ liệu" })).toBeInTheDocument();
    expect(screen.getAllByRole("radiogroup")).toHaveLength(6);
    const gap = screen.getByRole("region", { name: GAP });
    expect(within(gap).getByText(/7\.947 dòng bị ảnh hưởng/)).toBeInTheDocument();
    expect(within(gap).getByText(/Cột Tổng sau giảm giá/)).toBeInTheDocument();
    expect(within(gap).getAllByRole("row")).toHaveLength(6);
    expect(within(gap).getByText("105.000đ")).toBeInTheDocument();
    expect(
      within(gap).getByRole("radio", {
        name: "Phí thu hộ (ví dụ phí giao hàng), không tính vào doanh thu",
      }),
    ).toBeInTheDocument();
  });

  it("keeps the import disabled until every question is answered", async () => {
    renderView(POS_BATCH_ID);
    const submit = await screen.findByRole("button", { name: "Xác nhận tất cả" });
    expect(submit).toBeDisabled();
    expect(screen.getByText("Còn 6 câu hỏi về dữ liệu chưa trả lời")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("radio", { name: "Thu nhập của cửa hàng (phụ thu), tính vào doanh thu" }),
    );
    expect(screen.getByText("Còn 5 câu hỏi về dữ liệu chưa trả lời")).toBeInTheDocument();
    expect(submit).toBeDisabled();

    answerAll();
    expect(submit).toBeEnabled();
  });

  it("sends the answers with confirm, then the rules exist for the workspace", async () => {
    const sent = captureConfirm();
    renderView(POS_BATCH_ID);
    fireEvent.click(
      await screen.findByRole("radio", {
        name: "Thu nhập của cửa hàng (phụ thu), tính vào doanh thu",
      }),
    );
    answerAll();
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận tất cả" }));

    expect(await screen.findByText("Nhập dữ liệu xong", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(sent[0]).toMatchObject({
      answers: expect.arrayContaining([
        { questionId: "q-gap-15000", option: "include" },
        { questionId: "q-dup-lines", option: "drop" },
        { questionId: "q-purpose-soquy", option: "sales" },
      ]),
    });
    expect((sent[0] as { answers: unknown[] }).answers).toHaveLength(6);
  }, 15_000);

  it("shows a new round of questions in place and keeps earlier answers", async () => {
    const sent = captureConfirm();
    renderView(POS_BATCH_ID);
    const notes = await screen.findByLabelText("Vai trò cho Ghi chú").catch(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mở rộng Cửa hàng - DanhSachHoaDon" }));
      return screen.findByLabelText("Vai trò cho Ghi chú");
    });
    // Move the status role from "Trạng thái" to "Ghi chú".
    fireEvent.change(screen.getByLabelText("Vai trò cho Trạng thái"), {
      target: { value: "__none__" },
    });
    fireEvent.change(notes, { target: { value: "status" } });
    answerAll();
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận tất cả" }));

    const status = await screen.findByRole("region", {
      name: "Trạng thái “Giao gấp” trong cột Ghi chú chưa rõ nghĩa. Đơn có trạng thái này là gì?",
    });
    expect(
      screen.getByText("Có câu hỏi mới về dữ liệu — còn 1 câu chưa trả lời"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Xác nhận tất cả" })).toBeDisabled();
    // Earlier answers are still selected.
    expect(screen.getAllByRole("radio", { checked: true })).toHaveLength(6);

    fireEvent.click(within(status).getByRole("radio", { name: "Đang chờ" }));
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận tất cả" }));
    expect(await screen.findByText("Nhập dữ liệu xong", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(sent[1]).toMatchObject({
      answers: expect.arrayContaining([{ questionId: "q-status-giao-gap", option: "pending" }]),
    });
    expect((sent[1] as { answers: unknown[] }).answers).toHaveLength(7);
  }, 15_000);

  it("shows the server message when an answer is missing", async () => {
    server.use(
      http.post("*/api/v1/imports/:batchId/confirm", () =>
        HttpResponse.json(
          { code: "MISSING_ANSWER", message: "Hãy trả lời tất cả câu hỏi về dữ liệu" },
          { status: 400 },
        ),
      ),
    );
    renderView(POS_BATCH_ID);
    await screen.findByRole("heading", { name: "Câu hỏi về dữ liệu" });
    answerAll();
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận tất cả" }));
    expect(await screen.findByText("Hãy trả lời tất cả câu hỏi về dữ liệu")).toBeInTheDocument();
  });
});
