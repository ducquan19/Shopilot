import { render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { TopNav } from "./top-nav";

const pathname = vi.hoisted(() => ({ current: "/overview" }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
}));

const TABS = ["Tổng quan", "Hỏi đáp", "Đề xuất", "Dữ liệu"] as const;

describe("TopNav active tab", () => {
  test.each([
    ["/overview", "Tổng quan"],
    ["/chat", "Hỏi đáp"],
    ["/chat/3f6c1f1e-5d0c-4b8e-9d1a-1a2b3c4d5e6f", "Hỏi đáp"],
    ["/recommendations", "Đề xuất"],
    ["/data", "Dữ liệu"],
    ["/data/upload", "Dữ liệu"],
    ["/data/imports/batch-1", "Dữ liệu"],
  ])("%s → %s", (path, activeTab) => {
    pathname.current = path;
    render(<TopNav workspaceName="Shop mẫu" />);
    for (const tab of TABS) {
      const link = screen.getByRole("link", { name: tab });
      if (tab === activeTab) expect(link).toHaveAttribute("aria-current", "page");
      else expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("does not mark a tab whose path is only a prefix of the route", () => {
    pathname.current = "/database";
    render(<TopNav workspaceName="Shop mẫu" />);
    expect(screen.getByRole("link", { name: "Dữ liệu" })).not.toHaveAttribute("aria-current");
  });

  it("shows the upload button and the workspace menu", () => {
    pathname.current = "/overview";
    render(<TopNav workspaceName="Shop mẫu" />);
    expect(screen.getByRole("link", { name: "Tải dữ liệu" })).toHaveAttribute(
      "href",
      "/data/upload",
    );
    expect(screen.getByRole("button", { name: "Shop mẫu" })).toBeInTheDocument();
  });
});
