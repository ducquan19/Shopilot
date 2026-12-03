"use client";

import { ChevronDownIcon, LogOutIcon, UploadIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { EASE_BOARD, INDICATOR_DURATION } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { Logo } from "./logo";
import { isNavItemActive, NAV_ITEMS } from "./nav-items";
import { ThemeToggle } from "./theme-toggle";

type TopNavProps = {
  /** Workspace name ("Shop mẫu"); undefined while the session is loading. */
  workspaceName?: string;
  onSignOut?: () => void;
  uploadHref?: string;
};

/**
 * DESIGN.md → top-nav: 64px, sticky, logo + four tabs left, "Tải dữ liệu" + workspace menu right.
 * Under 1024px "Tải dữ liệu" becomes an icon button and the workspace menu shows an avatar;
 * under 640px the tabs move to the bottom tab bar (BottomNav).
 */
export function TopNav({ workspaceName, onSignOut, uploadHref = "/data/upload" }: TopNavProps) {
  const pathname = usePathname();
  const reduced = useReducedMotion();

  return (
    <header className="sticky top-0 z-40 flex h-16 print:hidden w-full items-center justify-between gap-lg border-b border-outline bg-surface px-md sm:px-lg xl:px-xl">
      <div className="flex h-full min-w-0 items-center gap-md lg:gap-xl">
        <Logo href="/overview" compact="md" />
        <nav
          aria-label="Điều hướng chính"
          className="flex h-full items-center gap-md max-sm:hidden lg:gap-xl"
        >
          {NAV_ITEMS.map((item) => {
            const active = isNavItemActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative inline-flex h-full items-center px-xs pt-0.5 text-title-md whitespace-nowrap transition-colors",
                  active ? "text-on-surface" : "text-on-surface-muted hover:text-on-surface",
                )}
              >
                {item.label}
                {/* The ember underline slides to the new tab (DESIGN.md → Shapes & Motion). */}
                {active ? (
                  <motion.span
                    layoutId="top-nav-underline"
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-primary"
                    transition={
                      reduced ? { duration: 0 } : { duration: INDICATOR_DURATION, ease: EASE_BOARD }
                    }
                  />
                ) : null}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-sm lg:gap-md">
        <Button asChild className="max-lg:size-11 max-lg:px-0">
          <Link href={uploadHref}>
            <UploadIcon aria-hidden="true" />
            <span className="max-lg:sr-only">Tải dữ liệu</span>
          </Link>
        </Button>
        {workspaceName === undefined ? (
          <Skeleton className="size-11 lg:h-10 lg:w-32" />
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="secondary"
                className="border-outline max-lg:size-11 max-lg:px-0 lg:px-3"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex size-7 items-center justify-center rounded-full bg-primary-container text-label-md text-on-primary-container lg:hidden"
                >
                  {workspaceName.trim().charAt(0).toUpperCase()}
                </span>
                <span className="max-lg:sr-only">{workspaceName}</span>
                <ChevronDownIcon
                  className="text-on-surface-muted max-lg:hidden"
                  aria-hidden="true"
                />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={() => onSignOut?.()}>
                <LogOutIcon aria-hidden="true" />
                Đăng xuất
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <ThemeToggle className="max-lg:size-11" />
      </div>
    </header>
  );
}
