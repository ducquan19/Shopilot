import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * Shopilot bag mark with the rising arrow (public/brand/shopilot-mark*.svg). Colors come
 * from the logo tokens, so it switches between the light and on-dark variants with the theme.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      className={cn("size-8", className)}
    >
      <path
        d="M24 21v-4a8 8 0 0 1 16 0v4"
        fill="none"
        strokeWidth={4.5}
        strokeLinecap="round"
        className="stroke-logo-body"
      />
      <rect x={9} y={20} width={46} height={38} rx={9} className="fill-logo-body" />
      <path
        d="M18 48l9-8 6 5 12-12M38 33h7v7"
        fill="none"
        strokeWidth={4.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-logo-arrow"
      />
    </svg>
  );
}

/**
 * Lockup geometry, in em of the wordmark size so it holds at any scale (nav, splash):
 * the mark is 1.23em; the wordmark is nudged down 0.14em so its baseline sits on the
 * bottom of the bag body and its cap height matches the body (Space Grotesk caps ≈ 0.72em).
 */
export const LOCKUP = {
  root: "inline-flex items-center gap-[0.27em] leading-none",
  mark: "size-[1.23em]",
  word: "relative top-[0.14em] font-display font-bold leading-none text-logo-body",
} as const;

/** "Sho" in ink + "pilot" in ember, set in the brand font. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn(LOCKUP.word, className)}>
      Sho<span className="text-logo-pilot">pilot</span>
    </span>
  );
}

/**
 * Mark + wordmark, linking home. `compact` keeps only the mark under 640px
 * (`"md"`: under 768px, where the app's top nav also holds the four tabs).
 */
export function Logo({ href = "/", compact = false }: { href?: string; compact?: boolean | "md" }) {
  return (
    <Link
      href={href}
      className={cn(LOCKUP.root, "shrink-0 rounded-md text-logo max-lg:min-h-11 max-lg:min-w-11")}
      aria-label="Shopilot"
    >
      <LogoMark className={LOCKUP.mark} />
      <Wordmark
        className={cn(compact === true && "max-sm:hidden", compact === "md" && "max-md:hidden")}
      />
    </Link>
  );
}
