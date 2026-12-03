import { render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { BottomNav } from "./bottom-nav";

const pathname = vi.hoisted(() => ({ current: "/overview" }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
}));

const TABS = [
  ["Tổng quan", "/overview"],
  ["Hỏi đáp", "/chat"],
  ["Đề xuất", "/recommendations"],
  ["Dữ liệu", "/data"],
] as const;

describe("BottomNav", () => {
  it("links the four main tabs", () => {
    pathname.current = "/overview";
    render(<BottomNav />);
    for (const [label, href] of TABS) {
      expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", href);
    }
  });

  test.each([
    ["/overview", "Tổng quan"],
    ["/chat/3f6c1f1e-5d0c-4b8e-9d1a-1a2b3c4d5e6f", "Hỏi đáp"],
    ["/recommendations", "Đề xuất"],
    ["/data/upload", "Dữ liệu"],
  ])("%s → %s is active", (path, activeTab) => {
    pathname.current = path;
    render(<BottomNav />);
    for (const [label] of TABS) {
      const link = screen.getByRole("link", { name: label });
      if (label === activeTab) expect(link).toHaveAttribute("aria-current", "page");
      else expect(link).not.toHaveAttribute("aria-current");
    }
  });
});
