/** Top navigation tabs (DESIGN.md → Layout). */
export const NAV_ITEMS = [
  { href: "/overview", label: "Tổng quan" },
  { href: "/chat", label: "Hỏi đáp" },
  { href: "/recommendations", label: "Đề xuất" },
  { href: "/data", label: "Dữ liệu" },
] as const;

/** A tab is active on its own route and on any nested route (/data/upload → "Dữ liệu"). */
export function isNavItemActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
