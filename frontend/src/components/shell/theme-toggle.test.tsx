import { fireEvent, render, screen } from "@testing-library/react";

import { THEME_STORAGE_KEY } from "@/lib/theme";

import { ThemeToggle } from "./theme-toggle";

afterEach(() => {
  delete document.documentElement.dataset.theme;
  localStorage.clear();
});

describe("ThemeToggle", () => {
  test.each([
    ["light-to-dark", "light", "Chuyển sang giao diện tối", "dark"],
    ["dark-to-light", "dark", "Chuyển sang giao diện sáng", "light"],
  ] as const)("%s", async (_id, start, label, end) => {
    document.documentElement.dataset.theme = start;
    render(<ThemeToggle />);

    fireEvent.click(screen.getByRole("button", { name: label }));

    expect(document.documentElement.dataset.theme).toBe(end);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(end);
    // The label flips once the html attribute change is observed.
    expect(
      await screen.findByRole("button", {
        name: end === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối",
      }),
    ).toBeInTheDocument();
  });
});
