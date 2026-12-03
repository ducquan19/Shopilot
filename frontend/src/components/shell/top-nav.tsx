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

/** DESIGN.md → top-nav: 64px, sticky, logo + four tabs left, "Tải dữ liệu" + workspace menu right. */
export function TopNav({ workspaceName, onSignOut, uploadHref = "/data/upload" }: TopNavProps) {
  const pathname = usePathname();
  const reduced = useReducedMotion();

  return (
    <header className="sticky top-0 z-40 flex h-16 print:hidden w-full items-center justify-between gap-lg border-b border-outline bg-surface px-lg xl:px-xl">
      <div className="flex h-full items-center gap-xl">
        <Logo href="/overview" />
        <nav aria-label="Điều hướng chính" className="flex h-full items-center gap-xl">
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

      <div className="flex shrink-0 items-center gap-md">
        <Button asChild>
          <Link href={uploadHref}>
            <UploadIcon aria-hidden="true" />
            Tải dữ liệu
          </Link>
        </Button>
        {workspaceName === undefined ? (
          <Skeleton className="h-10 w-32" />
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" className="border-outline px-3">
                {workspaceName}
                <ChevronDownIcon className="text-on-surface-muted" aria-hidden="true" />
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
        <ThemeToggle />
      </div>
    </header>
  );
}
