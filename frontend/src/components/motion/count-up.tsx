"use client";

import { animate, useReducedMotion, type AnimationPlaybackControls } from "motion/react";
import { useEffect, useLayoutEffect, useRef } from "react";

import { afterSplash } from "@/components/shell/splash-gate";
import { formatMoney, formatNumber } from "@/lib/format";
import { COUNT_DURATION, EASE_BOARD } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { useOnceInView } from "./use-once-in-view";

const FORMAT = { money: formatMoney, number: formatNumber } as const;

type CountUpProps = {
  value: number;
  format: keyof typeof FORMAT;
  /** Seconds after the number scrolls into view (or after the splash, with `waitForSplash`). */
  delay?: number;
  waitForSplash?: boolean;
  className?: string;
};

/**
 * A figure that counts up from 0 once, when it scrolls into view. The final value renders on
 * the server and reserves the width (an invisible copy underneath), so counting never shifts
 * the layout; reduced motion shows the final value straight away.
 */
export function CountUp({
  value,
  format,
  delay = 0,
  waitForSplash = false,
  className,
}: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useOnceInView(ref, 0.6);
  const reduced = useReducedMotion();
  const final = FORMAT[format](value);

  useLayoutEffect(() => {
    if (ref.current && !reduced) ref.current.textContent = FORMAT[format](0);
  }, [format, reduced]);

  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || !inView) return;
    let control: AnimationPlaybackControls | undefined;
    const play = () => {
      control = animate(0, value, {
        duration: COUNT_DURATION,
        delay,
        ease: EASE_BOARD,
        onUpdate: (latest) => {
          el.textContent = FORMAT[format](Math.round(latest));
        },
      });
    };
    let cancel = () => {};
    if (waitForSplash) cancel = afterSplash(play);
    else play();
    return () => {
      cancel();
      control?.stop();
    };
  }, [value, format, delay, waitForSplash, reduced, inView]);

  return (
    <span className={cn("inline-grid tabular-nums", className)}>
      <span aria-hidden="true" className="invisible [grid-area:1/1]">
        {final}
      </span>
      <span ref={ref} className="[grid-area:1/1]">
        {final}
      </span>
    </span>
  );
}
