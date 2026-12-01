import type { DOMKeyframesDefinition } from "motion/react";

/**
 * Motion tokens (DESIGN.md → Shapes & Motion). Every animation uses the one easing curve,
 * mirrored from `--ease-board` in globals.css, and animates only transform and opacity
 * (plus SVG stroke offsets for line drawings and text for count-ups).
 */

/** `cubic-bezier(0.16, 1, 0.3, 1)`, the same curve as `--ease-board`. */
export const EASE_BOARD = [0.16, 1, 0.3, 1] as const;

/** Landing fade-up: 16px, 800ms, children 80ms apart. */
export const FADE_UP_Y = 16;
export const FADE_UP_DURATION = 0.8;
export const STAGGER = 0.08;

/** Line drawings and count-ups. */
export const DRAW_DURATION = 0.9;
export const COUNT_DURATION = 1.2;

/** Trang chủ inertia scrolling (Lenis): how long a wheel or anchor scroll glides, in s. */
export const SCROLL_DURATION = 1.1;

/** App page enter: fade up 8px. */
export const PAGE_ENTER_Y = 8;
export const PAGE_ENTER_DURATION = 0.35;

/** Indicators that slide between tabs / segments (nav underline, period picker). */
export const INDICATOR_DURATION = 0.4;

/** Figures gliding to a new value when data changes. */
export const NUMBER_TWEEN_DURATION = 0.6;

/** Hỏi đáp: "Cách tính" panel sliding in/out and the chat column gliding aside. */
export const PANEL_DURATION = 0.4;

/** Recharts series animating in / to new data, in ms. */
export const CHART_ANIMATION_MS = 700;

/** Public top bar sliding away / back while scrolling. */
export const NAV_HIDE_DURATION = 0.35;

/** Hero object: rotates ±1.5° around its hanging point, one full swing every 5s. */
export const SWAY_DEGREES = 1.5;
export const SWAY_PERIOD = 5;

/**
 * One step of a landing `MotionSequence`: every element matching `target` inside the wrapper
 * starts at `from` and animates to `to`, `stagger` seconds apart. Plain data, so server
 * components can declare sequences.
 */
export type SequenceStep = {
  /** CSS selector, matched inside the sequence wrapper in document order. */
  target: string;
  from: DOMKeyframesDefinition;
  to: DOMKeyframesDefinition;
  /** Seconds after the sequence starts. */
  delay?: number;
  /** Seconds between matched elements. */
  stagger?: number;
  /** Seconds; default FADE_UP_DURATION. */
  duration?: number;
  /** Line drawing: normalizes each SVG shape's length so stroke offsets 1 → 0 draw it on. */
  draw?: boolean;
};

/** Fade up 16px. */
export const FADE_UP = {
  from: { opacity: 0, y: FADE_UP_Y },
  to: { opacity: 1, y: 0 },
} as const satisfies Pick<SequenceStep, "from" | "to">;

/** Grow from the left edge (bars). */
export const GROW_X = {
  from: { scaleX: 0, originX: 0 },
  to: { scaleX: 1 },
} as const satisfies Pick<SequenceStep, "from" | "to">;

/** Draw SVG strokes on (use with `draw: true`). */
export const DRAW_ON = {
  from: { strokeDashoffset: 1 },
  to: { strokeDashoffset: 0 },
} as const satisfies Pick<SequenceStep, "from" | "to">;
