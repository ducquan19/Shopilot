"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

import { formatValue, type ValueFormat } from "@/components/charts/value-format";
import { EASE_BOARD, NUMBER_TWEEN_DURATION } from "@/lib/motion";

type AnimatedNumberProps = {
  value: number;
  /** Display format (components/charts/value-format), e.g. "money". */
  format: ValueFormat;
  className?: string;
};

/**
 * A figure that glides from its previous value to the new one when the data changes (e.g.
 * switching the period on Tổng quan). The first render shows the real value straight away,
 * never a count from 0; reduced motion jumps to the new value.
 */
export function AnimatedNumber({ value, format: kind, className }: AnimatedNumberProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const reduced = useReducedMotion();

  useEffect(() => {
    const format = (n: number) => formatValue(n, kind);
    const el = ref.current;
    const from = shown.current;
    if (!el || from === value) return;
    if (reduced) {
      shown.current = value;
      el.textContent = format(value);
      return;
    }
    const control = animate(from, value, {
      duration: NUMBER_TWEEN_DURATION,
      ease: EASE_BOARD,
      onUpdate: (latest) => {
        shown.current = latest;
        el.textContent = format(Math.round(latest));
      },
      onComplete: () => {
        shown.current = value;
        el.textContent = format(value);
      },
    });
    return () => control.stop();
  }, [value, kind, reduced]);

  return (
    <span ref={ref} className={className}>
      {formatValue(value, kind)}
    </span>
  );
}
