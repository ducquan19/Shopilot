import { render, screen } from "@testing-library/react";

import { CountUp } from "./count-up";
import { StatusSwap } from "./status-swap";

describe("landing motion", () => {
  it("CountUp reserves the final value's width with an invisible copy", () => {
    const { container } = render(<CountUp value={421_295_000} format="money" />);
    const reserve = container.querySelector('[aria-hidden="true"]');
    expect(reserve).toHaveTextContent("421.295.000đ");
    expect(reserve).toHaveClass("invisible");
  });

  it("StatusSwap keeps both labels in one cell and exposes only the final one", () => {
    render(
      <StatusSwap
        from={{ status: "processing", label: "Đang xử lý…" }}
        to={{ status: "success", label: "Đã đọc" }}
      />,
    );
    expect(screen.getByText("Đã đọc")).toBeInTheDocument();
    expect(screen.getByText("Đang xử lý…").closest('[aria-hidden="true"]')).not.toBeNull();
  });
});
