"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

import { readTheme, subscribeTheme, switchTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** Server render has no theme yet; the icon fills in after hydration. */
const getServerTheme = (): Theme | null => null;

/** Light/dark switch for the top navs: the new theme spreads from the button. Saved in localStorage. */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore<Theme | null>(subscribeTheme, readTheme, getServerTheme);
  const next: Theme = theme === "dark" ? "light" : "dark";
  const label = next === "dark" ? "Chuyển sang giao diện tối" : "Chuyển sang giao diện sáng";

  return (
    <button
      type="button"
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        switchTheme(next, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
      }}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-md border border-outline text-on-surface-muted transition-colors hover:bg-surface-muted hover:text-on-surface",
        className,
      )}
    >
      {theme === null ? null : theme === "dark" ? (
        <SunIcon className="size-4" aria-hidden="true" />
      ) : (
        <MoonIcon className="size-4" aria-hidden="true" />
      )}
    </button>
  );
}
