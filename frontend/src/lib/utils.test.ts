import { cn } from "./utils";

describe("cn", () => {
  test.each([
    ["keeps-size-and-color", "text-title-md text-on-primary", "text-title-md text-on-primary"],
    ["later-size-wins", "text-body-md text-label-md", "text-label-md"],
    ["later-color-wins", "text-primary text-danger", "text-danger"],
    ["eyebrow-size-and-color", "text-eyebrow text-on-primary", "text-eyebrow text-on-primary"],
    ["wordmark-size-and-color", "text-wordmark text-on-surface", "text-wordmark text-on-surface"],
    ["logo-size-and-color", "text-logo text-logo-body", "text-logo text-logo-body"],
    ["spacing-token-conflict", "p-md p-lg", "p-lg"],
    ["spacing-3xl-conflict", "py-xxl py-3xl", "py-3xl"],
    ["shadow-token-conflict", "shadow-card shadow-overlay", "shadow-overlay"],
    // A later numeric spacing class must replace a token (PageContainer "pb-xxl" + "pb-0").
    ["numeric-spacing-overrides-token", "px-lg pb-xxl pb-0", "px-lg pb-0"],
    ["token-overrides-numeric-spacing", "pb-0 pb-xxl", "pb-xxl"],
    ["numeric-gap-overrides-token", "gap-md gap-2", "gap-2"],
  ])("%s", (_id, input, expected) => {
    expect(cn(input)).toBe(expected);
  });
});
