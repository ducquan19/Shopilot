import Link from "next/link";

import { Button } from "@/components/ui/button";

import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

/** Top nav of public pages: logo left; "Đăng nhập" link and "Đăng ký" button right (DESIGN.md → Screens 1). */
export function PublicNav() {
  return (
    <header className="sticky top-0 z-40 flex h-16 w-full items-center justify-between gap-md border-b border-outline bg-surface px-md sm:px-lg xl:px-xl">
      <Logo compact />
      <nav aria-label="Tài khoản" className="flex items-center gap-sm sm:gap-md">
        <Link
          href="/login"
          className="text-title-md whitespace-nowrap text-on-surface-muted hover:text-on-surface"
        >
          Đăng nhập
        </Link>
        <Button variant="secondary" asChild>
          <Link href="/signup">Đăng ký</Link>
        </Button>
        <ThemeToggle />
      </nav>
    </header>
  );
}
