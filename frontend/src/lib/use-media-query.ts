"use client";

import { useSyncExternalStore } from "react";

/** Below the laptop breakpoint (DESIGN.md → Layout: < 1024px is mobile and tablet). */
const BELOW_LAPTOP = "(max-width: 1023.98px)";

function subscribe(query: string, onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => {};
  const list = window.matchMedia(query);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

/** Whether a CSS media query matches; false on the server and where matchMedia is missing. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => subscribe(query, onChange),
    () => typeof window.matchMedia === "function" && window.matchMedia(query).matches,
    () => false,
  );
}

/** True under 1024px, where side panels become sheets. */
export function useIsBelowLaptop(): boolean {
  return useMediaQuery(BELOW_LAPTOP);
}
