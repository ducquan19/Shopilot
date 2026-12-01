"use client";

import { motion, useReducedMotion } from "motion/react";
import { useRef } from "react";

import { useOnceInView } from "@/components/motion/use-once-in-view";
import { EASE_BOARD } from "@/lib/motion";

/**
 * Shop mẫu's revenue for the 12 full months 09/2025–08/2026, in triệu (DESIGN.md → Screens 2,
 * "Doanh thu theo tháng").
 */
const REVENUE = [271, 296, 265, 306, 295, 199, 309, 328, 334, 325, 360, 421] as const;
const MIN = 180;
const MAX = 440;
const LEFT = 10;
const STEP = 20;
const TOP = 12;
const BOTTOM = 88;

const points = REVENUE.map((value, index) => ({
  x: LEFT + index * STEP,
  y: BOTTOM - ((value - MIN) / (MAX - MIN)) * (BOTTOM - TOP),
}));
const LINE = points.map((p, index) => `${index === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" ");
const LAST = points[points.length - 1] ?? { x: 0, y: 0 };
const DRAW_SECONDS = 1.8;

/**
 * Shop mẫu's monthly revenue line drawing itself left to right when it scrolls into view;
 * then the last month (08/2026) lights up in ember and keeps a soft pulse. Reduced motion:
 * the finished chart, still. Decorative only.
 */
export function DrawnChart({ className }: { className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const inView = useOnceInView(ref, 0.5);
  const reduced = useReducedMotion() === true;
  const play = inView || reduced;
  const instant = { duration: 0 };

  return (
    <svg
      ref={ref}
      viewBox="0 0 240 100"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {[TOP, (TOP + BOTTOM) / 2, BOTTOM].map((y) => (
        <path
          key={y}
          d={`M${LEFT} ${y}H${LAST.x}`}
          strokeWidth={1}
          strokeDasharray="3 4"
          className="stroke-outline"
        />
      ))}
      <motion.path
        d={LINE}
        strokeWidth={2}
        className="stroke-on-surface"
        initial={{ pathLength: 0 }}
        animate={play ? { pathLength: 1 } : undefined}
        transition={reduced ? instant : { duration: DRAW_SECONDS, ease: EASE_BOARD }}
      />
      {/* 08/2026: the month that matters, in ember */}
      <motion.circle
        cx={LAST.x}
        cy={LAST.y}
        r={8}
        className="fill-primary-container"
        style={{ originX: "50%", originY: "50%" }}
        initial={{ opacity: 0, scale: 0.4 }}
        animate={
          play && !reduced
            ? { opacity: [0, 0.9, 0], scale: [0.4, 1.4, 1.8] }
            : { opacity: reduced ? 0.9 : 0 }
        }
        transition={
          reduced
            ? instant
            : { duration: 1.8, delay: DRAW_SECONDS, repeat: Infinity, ease: EASE_BOARD }
        }
      />
      <motion.circle
        cx={LAST.x}
        cy={LAST.y}
        r={3.5}
        strokeWidth={2}
        className="fill-surface stroke-primary"
        initial={{ opacity: 0 }}
        animate={play ? { opacity: 1 } : undefined}
        transition={reduced ? instant : { duration: 0.3, delay: DRAW_SECONDS * 0.8 }}
      />
      <motion.text
        x={LAST.x}
        y={LAST.y - 10}
        textAnchor="end"
        // viewBox units: part of the drawing's geometry, scales with it
        fontSize={9}
        className="fill-primary font-mono font-semibold"
        initial={{ opacity: 0 }}
        animate={play ? { opacity: 1 } : undefined}
        transition={reduced ? instant : { duration: 0.4, delay: DRAW_SECONDS * 0.85 }}
      >
        421 triệu
      </motion.text>
      <text x={LEFT} y={BOTTOM + 10} fontSize={8} className="fill-on-surface-muted font-mono">
        09/2025
      </text>
      <text
        x={LAST.x}
        y={BOTTOM + 10}
        textAnchor="end"
        fontSize={8}
        className="fill-on-surface-muted font-mono"
      >
        08/2026
      </text>
    </svg>
  );
}
