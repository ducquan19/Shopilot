"use client";

import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useEffect, useState } from "react";

import { afterSplash } from "@/components/shell/splash-gate";
import { DRAW_DURATION, EASE_BOARD, SWAY_DEGREES, SWAY_PERIOD } from "@/lib/motion";

/** Hero line art: how far the bag drifts (px) over the first 800px of scroll. */
const PARALLAX = [0, 120];

/**
 * Hero object (Trang chủ): the Shopilot bag in line art, hanging on a string. Once the splash
 * rolls up, its strokes draw on (string → handle → bag → rising arrow, the ember bar last),
 * then it sways ±1.5° around the hanging point and drifts with scroll. Reduced motion shows
 * it still and complete. Decorative only.
 */
export function HangingBag({ className }: { className?: string }) {
  const reduced = useReducedMotion() === true;
  const [ready, setReady] = useState(false);
  const { scrollY } = useScroll();
  const drift = useTransform(scrollY, [0, 800], PARALLAX);

  useEffect(() => afterSplash(() => setReady(true)), []);

  const show = ready || reduced;
  const draw = (delay: number, duration = DRAW_DURATION) => ({
    initial: { pathLength: 0, opacity: 0 },
    animate: show ? { pathLength: 1, opacity: 1 } : undefined,
    transition: reduced
      ? { duration: 0 }
      : {
          pathLength: { duration, delay, ease: EASE_BOARD },
          opacity: { duration: 0.01, delay },
        },
  });

  return (
    <motion.div aria-hidden="true" className={className} style={reduced ? undefined : { y: drift }}>
      <motion.div
        style={{ originX: 0.5, originY: 0 }}
        initial={{ rotate: 0 }}
        animate={
          show && !reduced ? { rotate: [0, SWAY_DEGREES, 0, -SWAY_DEGREES, 0] } : { rotate: 0 }
        }
        transition={{
          duration: SWAY_PERIOD,
          ease: EASE_BOARD,
          repeat: Infinity,
          delay: reduced ? 0 : 1.6,
        }}
      >
        <svg
          viewBox="0 0 200 320"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-auto w-full overflow-visible"
        >
          {/* string */}
          <motion.path
            d="M100 0V92"
            strokeWidth={1.5}
            className="stroke-outline-strong"
            {...draw(0, 0.6)}
          />
          {/* handle */}
          <motion.path
            d="M74 140v-22a26 26 0 0 1 52 0v22"
            strokeWidth={2}
            className="stroke-on-surface"
            {...draw(0.35)}
          />
          {/* bag body and its top fold */}
          <motion.rect
            x={40}
            y={140}
            width={120}
            height={150}
            rx={4}
            strokeWidth={2}
            className="stroke-on-surface"
            {...draw(0.55)}
          />
          <motion.path
            d="M40 162h120"
            strokeWidth={1.5}
            className="stroke-outline-strong"
            {...draw(0.9, 0.6)}
          />
          {/* rising arrow */}
          <motion.path
            d="M64 246l28-28 18 16 26-30M118 204h18v18"
            strokeWidth={2.5}
            className="stroke-on-surface"
            {...draw(1.05)}
          />
          {/* ember accent bar: last */}
          <motion.path
            d="M64 268h48"
            strokeWidth={4}
            className="stroke-accent"
            {...draw(1.45, 0.5)}
          />
        </svg>
      </motion.div>
    </motion.div>
  );
}
