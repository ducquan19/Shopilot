import { DatabaseIcon, LayoutDashboardIcon, LightbulbIcon, MessageSquareIcon } from "lucide-react";

/** Main navigation: top-nav tabs, and the bottom tab bar on mobile (DESIGN.md → Layout). */
export const NAV_ITEMS = [
  { href: "/overview", label: "Tổng quan", icon: LayoutDashboardIcon },
  { href: "/chat", label: "Hỏi đáp", icon: MessageSquareIcon },
  { href: "/recommendations", label: "Đề xuất", icon: LightbulbIcon },
  { href: "/data", label: "Dữ liệu", icon: DatabaseIcon },
] as const;

/** A tab is active on its own route and on any nested route (/data/upload → "Dữ liệu"). */
export function isNavItemActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
