import { render, screen } from "@testing-library/react";

import NotFound from "./not-found";

describe("404", () => {
  it("404 explains the missing page in Vietnamese and links home", () => {
    render(<NotFound />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Không tìm thấy trang này" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Về Trang chủ" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Mở Tổng quan" })).toHaveAttribute("href", "/overview");
  });
});
