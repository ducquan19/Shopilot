"use client";

import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { useState, type ReactNode } from "react";

import { EASE_BOARD, NAV_HIDE_DURATION } from "@/lib/motion";

/** Below this scroll position (px, the nav height) the nav always shows. */
const ALWAYS_SHOWN_ABOVE = 64;
/** Ignore scroll jitter smaller than this (px). */
const MIN_DELTA = 4;

/**
 * Sticky top bar of public pages that slides away while scrolling down and comes back on
 * any scroll up (DESIGN.md → Shapes & Motion). It also comes back when it holds keyboard
 * focus. Only transform animates, so the page never reflows; reduced motion snaps.
 */
export function AutoHideHeader({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const { scrollY } = useScroll();
  const reduced = useReducedMotion();
  const [hidden, setHidden] = useState(false);
  const [focused, setFocused] = useState(false);

  useMotionValueEvent(scrollY, "change", (latest) => {
    const previous = scrollY.getPrevious() ?? 0;
    const delta = latest - previous;
    if (latest < ALWAYS_SHOWN_ABOVE) setHidden(false);
    else if (delta > MIN_DELTA) setHidden(true);
    else if (delta < -MIN_DELTA) setHidden(false);
  });

  return (
    <motion.header
      className={className}
      data-hidden={hidden && !focused ? "" : undefined}
      initial={false}
      animate={{ y: hidden && !focused ? "-100%" : "0%" }}
      transition={reduced ? { duration: 0 } : { duration: NAV_HIDE_DURATION, ease: EASE_BOARD }}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      {children}
    </motion.header>
  );
}
