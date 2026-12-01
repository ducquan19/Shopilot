import { readFileSync } from "node:fs";
import { join } from "node:path";

// Vitest runs from frontend/; under jsdom, import.meta.url is not a file URL.
const css = readFileSync(join(process.cwd(), "src/styles/globals.css"), "utf8");

describe("globals.css", () => {
  // Dữ liệu tabs differ in height; without a reserved gutter the scrollbar comes and goes and the
  // whole page shifts 16px sideways on every switch. Layout itself can't be measured in jsdom.
  it("reserves the scrollbar gutter on <html>", () => {
    const html = /\n {2}html \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(html).toMatch(/scrollbar-gutter:\s*stable/);
  });

  // Tables sit in an overflow-x-auto box, which makes overflow-y auto too: a row that slides in
  // would overflow it for a moment and flash a vertical scrollbar. Rows only fade.
  it("table rows fade in without moving", () => {
    const rowIn = /@keyframes row-in \{([\s\S]*?)\n {2}\}/.exec(css)?.[1] ?? "";
    expect(rowIn).toContain("opacity: 0");
    expect(rowIn).not.toMatch(/transform|translate/);
  });
});
