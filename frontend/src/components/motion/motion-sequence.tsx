"use client";

import { animate, useReducedMotion, type AnimationPlaybackControls } from "motion/react";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

import { afterSplash } from "@/components/shell/splash-gate";
import { EASE_BOARD, FADE_UP_DURATION, type SequenceStep } from "@/lib/motion";

import { useOnceInView } from "./use-once-in-view";

type MotionSequenceProps = {
  steps: readonly SequenceStep[];
  as?: "div" | "section";
  /** Hero: wait until the landing splash starts rolling up. */
  waitForSplash?: boolean;
  /** Share of the wrapper that must be visible to start (0–1). */
  amount?: number;
  className?: string;
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  children: ReactNode;
};

type Target = HTMLElement | SVGElement;

function select(root: HTMLElement, step: SequenceStep): NodeListOf<Target> {
  return root.querySelectorAll<Target>(step.target);
}

/**
 * Plays a landing choreography once, when the wrapper scrolls into view (DESIGN.md → Shapes &
 * Motion). Elements render in their final state on the server, so the page reads fine without
 * JavaScript; with reduced motion nothing moves. Steps animate transform/opacity only (plus
 * stroke offsets for line drawings), so nothing shifts the layout.
 */
export function MotionSequence({
  steps,
  as = "div",
  waitForSplash = false,
  amount = 0.2,
  children,
  ...rest
}: MotionSequenceProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useOnceInView(ref, amount);
  const reduced = useReducedMotion();

  // Hide everything before the first paint so the sequence starts from `from`.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || reduced) return;
    for (const step of steps) {
      const elements = select(root, step);
      if (elements.length === 0) continue;
      if (step.draw) {
        for (const el of elements) {
          el.setAttribute("pathLength", "1");
          el.style.strokeDasharray = "1";
        }
      }
      animate(elements, step.from, { duration: 0 });
    }
  }, [steps, reduced]);

  useEffect(() => {
    const root = ref.current;
    if (!root || reduced || !inView) return;
    const controls: AnimationPlaybackControls[] = [];
    const play = () => {
      for (const step of steps) {
        const elements = select(root, step);
        if (elements.length === 0) continue;
        const start = step.delay ?? 0;
        const gap = step.stagger ?? 0;
        controls.push(
          animate(elements, step.to, {
            duration: step.duration ?? FADE_UP_DURATION,
            ease: EASE_BOARD,
            delay: (index: number) => start + index * gap,
          }),
        );
      }
    };
    let cancel = () => {};
    if (waitForSplash) cancel = afterSplash(play);
    else play();
    return () => {
      cancel();
      for (const control of controls) control.stop();
    };
  }, [steps, reduced, inView, waitForSplash]);

  const Tag = as;
  return (
    <Tag ref={ref} {...rest}>
      {children}
    </Tag>
  );
}
