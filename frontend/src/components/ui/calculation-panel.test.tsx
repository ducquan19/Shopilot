import { render, screen, within } from "@testing-library/react";

import { CalculationPanel } from "./calculation-panel";

const BASE = {
  periods: ["tháng vừa rồi = 01/08/2026 – 31/08/2026"],
  anchor: "14/09/2026 (ngày có dữ liệu mới nhất)",
  metrics: ["Doanh thu — tổng tiền các đơn đã hoàn thành"],
  sources: [
    {
      name: "Cửa hàng - DanhSachHoaDon",
      columns: ["Thời gian", "Trạng thái", "Tổng sau giảm giá"],
    },
  ],
  sql: "SELECT 1",
  rowCount: 8354,
};

describe("CalculationPanel (F08)", () => {
  it("lists each table with the original columns used", () => {
    render(<CalculationPanel {...BASE} />);
    const panel = screen.getByRole("complementary", { name: "Cách tính" });
    expect(within(panel).getByText("Cửa hàng - DanhSachHoaDon")).toBeInTheDocument();
    expect(
      within(panel).getByText("Cột: Thời gian, Trạng thái, Tổng sau giảm giá"),
    ).toBeInTheDocument();
    expect(within(panel).getByText("8.354 dòng dữ liệu tham gia tính toán")).toBeInTheDocument();
  });

  it("shows the workspace rules applied", () => {
    render(
      <CalculationPanel
        {...BASE}
        rules={["Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon): Phí thu hộ"]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Quy tắc dữ liệu" })).toBeInTheDocument();
    expect(
      screen.getByText("Khoản 15.000đ ngoài tiền món của đơn (DanhSachHoaDon): Phí thu hộ"),
    ).toBeInTheDocument();
  });

  it("hides the rules section when no rule applies", () => {
    render(<CalculationPanel {...BASE} />);
    expect(screen.queryByRole("heading", { name: "Quy tắc dữ liệu" })).not.toBeInTheDocument();
  });
});
