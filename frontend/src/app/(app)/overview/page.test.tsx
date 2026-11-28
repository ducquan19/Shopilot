import { render, screen } from "@testing-library/react";

import OverviewPage from "./page";

describe("OverviewPage", () => {
  it("renders the placeholder heading", () => {
    render(<OverviewPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Tổng quan" })).toBeInTheDocument();
  });
});
