"use client";

import { ChevronDownIcon, LogOutIcon, UploadIcon } from "lucide-react";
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

  return (
    <header className="sticky top-0 z-40 flex h-16 w-full items-center justify-between gap-lg border-b border-outline bg-surface px-lg xl:px-xl">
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
                  "inline-flex h-full items-center border-b-2 px-xs pt-0.5 text-title-md whitespace-nowrap transition-colors",
                  active
                    ? "border-primary text-on-surface"
                    : "border-transparent text-on-surface-muted hover:text-on-surface",
                )}
              >
                {item.label}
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
