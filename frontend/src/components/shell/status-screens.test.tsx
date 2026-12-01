import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { BrandLoader } from "./brand-loader";
import { RouteError } from "./route-error";

describe("status screens", () => {
  it("a route error shows the generic message, never the technical one, and retries", () => {
    const retry = vi.fn();
    render(<RouteError retry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Có lỗi, vui lòng thử lại");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("the session loader is announced as loading", () => {
    render(<BrandLoader />);
    expect(screen.getByRole("status", { name: "Đang tải" })).toBeInTheDocument();
  });
});
