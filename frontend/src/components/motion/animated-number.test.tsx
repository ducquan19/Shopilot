import { render, screen } from "@testing-library/react";

import { AnimatedNumber } from "./animated-number";

describe("AnimatedNumber", () => {
  it("shows the real value on first render, never a count from 0", () => {
    render(<AnimatedNumber value={421_295_000} format="money" />);
    expect(screen.getByText("421.295.000đ")).toBeInTheDocument();
  });
});
