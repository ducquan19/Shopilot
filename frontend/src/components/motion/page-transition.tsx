"use client";

import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

import { EASE_BOARD, PAGE_ENTER_DURATION, PAGE_ENTER_Y } from "@/lib/motion";

/**
 * App page enter (DESIGN.md → Shapes & Motion): each new page fades up 8px while the top nav
 * stays put. Mounted by app/(app)/template.tsx, which remounts on every navigation. Ends at
 * `transform: none`, so sticky and fixed children behave as usual; reduced motion: no motion.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className="flex flex-1 flex-col"
      initial={{ opacity: 0, y: PAGE_ENTER_Y }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0 } : { duration: PAGE_ENTER_DURATION, ease: EASE_BOARD }}
    >
      {children}
    </motion.div>
  );
}
