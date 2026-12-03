"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

import { isNavItemActive, NAV_ITEMS } from "./nav-items";

/**
 * DESIGN.md → Layout (< 640px): fixed bottom tab bar with the four items (icon + label).
 * Hidden from 640px, where the top nav shows the tabs. Each item is at least 44px high.
 */
export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Điều hướng chính"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-outline bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden print:hidden"
    >
      <ul className="grid h-16 grid-cols-4">
        {NAV_ITEMS.map((item) => {
          const active = isNavItemActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.href} className="flex">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex flex-1 flex-col items-center justify-center gap-xs text-label-md transition-colors",
                  active ? "text-on-surface" : "text-on-surface-muted hover:text-on-surface",
                )}
              >
                {active ? (
                  <span aria-hidden="true" className="absolute inset-x-md top-0 h-0.5 bg-primary" />
                ) : null}
                <Icon className={cn("size-5", active && "text-primary")} aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
