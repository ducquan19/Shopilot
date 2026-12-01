"use client";

import { cubicBezier, useReducedMotion } from "motion/react";

import { CHART_ANIMATION_MS, EASE_BOARD } from "@/lib/motion";

const easeBoard = cubicBezier(...EASE_BOARD);

/**
 * Recharts animation props: series draw in on first paint and glide to new data (e.g. a new
 * period on Tổng quan) with the board easing; off with reduced motion.
 */
export function useChartAnimation() {
  const reduced = useReducedMotion() === true;
  return {
    isAnimationActive: !reduced,
    animationBegin: 0,
    animationDuration: CHART_ANIMATION_MS,
    animationEasing: easeBoard,
  } as const;
}
