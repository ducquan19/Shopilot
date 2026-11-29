import { cn } from "./utils";

describe("cn", () => {
  test.each([
    ["keeps-size-and-color", "text-title-md text-on-primary", "text-title-md text-on-primary"],
    ["later-size-wins", "text-body-md text-label-md", "text-label-md"],
    ["later-color-wins", "text-primary text-danger", "text-danger"],
    ["spacing-token-conflict", "p-md p-lg", "p-lg"],
    ["shadow-token-conflict", "shadow-card shadow-overlay", "shadow-overlay"],
  ])("%s", (_id, input, expected) => {
    expect(cn(input)).toBe(expected);
  });
});
