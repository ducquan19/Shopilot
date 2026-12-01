"use client";

import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useEffect, useState } from "react";

import { afterSplash } from "@/components/shell/splash-gate";
import { DRAW_DURATION, EASE_BOARD, SWAY_DEGREES, SWAY_PERIOD } from "@/lib/motion";

/** Hero line art: how far the bag drifts (px) over the first 800px of scroll. */
const PARALLAX = [0, 120];

/** Files that float up and drop into the bag (viewBox units; `to` is the bag's mouth). */
const FILES = [
  { label: ".xlsx", from: { x: -56, y: 330 }, via: { x: 4, y: 60 } },
  { label: ".csv", from: { x: 160, y: 345 }, via: { x: 150, y: 52 } },
  { label: ".sql", from: { x: 46, y: 372 }, via: { x: 70, y: 44 } },
] as const;
const FILE_MOUTH = { x: 76, y: 146 };
const FILE_FLIGHT = 2.4;
const FILE_GAP = 0.9;

type HangingBagProps = {
  className?: string;
  /** Spreadsheet files float up and drop into the bag, one after another, in a loop. */
  files?: boolean;
  /** Drift with page scroll (hero only). */
  parallax?: boolean;
};

/**
 * The Shopilot bag in line art, hanging on a string (Trang chủ hero, the Đăng nhập / Đăng ký
 * panel, "Chưa có dữ liệu" empty states). Once the splash rolls up, its strokes draw on
 * (string → handle → bag → rising arrow, the ember bar last), then it sways ±1.5° around the
 * hanging point; optionally files drop into it and it drifts with scroll. Reduced motion
 * shows it still and complete, without files. Decorative only.
 */
export function HangingBag({ className, files = false, parallax = true }: HangingBagProps) {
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
    <motion.div
      aria-hidden="true"
      className={className}
      style={reduced || !parallax ? undefined : { y: drift }}
    >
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
          {/* files dropping in (behind the bag's strokes) */}
          {files && show && !reduced
            ? FILES.map((file, index) => (
                <motion.g
                  key={file.label}
                  initial={{ x: file.from.x, y: file.from.y, opacity: 0 }}
                  animate={{
                    x: [file.from.x, file.via.x, FILE_MOUTH.x],
                    y: [file.from.y, file.via.y, FILE_MOUTH.y],
                    opacity: [0, 1, 1, 0],
                  }}
                  transition={{
                    duration: FILE_FLIGHT,
                    ease: EASE_BOARD,
                    times: [0, 0.6, 1],
                    // Per-value options replace the defaults, so repeat the timing here.
                    opacity: {
                      duration: FILE_FLIGHT,
                      times: [0, 0.15, 0.85, 1],
                      delay: 1.8 + index * FILE_GAP,
                      repeat: Infinity,
                      repeatDelay: FILES.length * FILE_GAP,
                    },
                    delay: 1.8 + index * FILE_GAP,
                    repeat: Infinity,
                    repeatDelay: FILES.length * FILE_GAP,
                  }}
                >
                  <rect
                    width={48}
                    height={26}
                    rx={4}
                    strokeWidth={1.5}
                    className="fill-surface stroke-outline-strong"
                  />
                  <text
                    x={24}
                    y={17}
                    textAnchor="middle"
                    // viewBox units: part of the drawing's geometry, scales with it
                    fontSize={11}
                    className="fill-primary font-mono"
                    stroke="none"
                  >
                    {file.label}
                  </text>
                </motion.g>
              ))
            : null}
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
