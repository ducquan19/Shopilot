"use client";

import { animate, useReducedMotion, type AnimationPlaybackControls } from "motion/react";
import { useEffect, useLayoutEffect, useRef } from "react";

import { StatusChip, type Status } from "@/components/ui/status-chip";
import { EASE_BOARD } from "@/lib/motion";

import { useOnceInView } from "./use-once-in-view";

type Chip = { status: Status; label: string };

type StatusSwapProps = {
  /** Shown first, e.g. "Đang xử lý…". */
  from: Chip;
  /** The final label, e.g. "Đã đọc"; rendered on the server and with reduced motion. */
  to: Chip;
  /** Seconds after scrolling into view before the chip changes. */
  delay?: number;
};

/**
 * A status chip that changes to its final label once, when it scrolls into view. Both chips
 * share one grid cell (sized to the wider one), so the swap never shifts the layout.
 */
export function StatusSwap({ from, to, delay = 1 }: StatusSwapProps) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const fromRef = useRef<HTMLSpanElement>(null);
  const toRef = useRef<HTMLSpanElement>(null);
  const inView = useOnceInView(rootRef, 0.6);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    if (reduced || !fromRef.current || !toRef.current) return;
    animate(fromRef.current, { opacity: 1 }, { duration: 0 });
    animate(toRef.current, { opacity: 0, scale: 0.9 }, { duration: 0 });
  }, [reduced]);

  useEffect(() => {
    if (reduced || !inView || !fromRef.current || !toRef.current) return;
    const options = { duration: 0.4, delay, ease: EASE_BOARD };
    const controls: AnimationPlaybackControls[] = [
      animate(fromRef.current, { opacity: 0, scale: 0.9 }, options),
      animate(toRef.current, { opacity: 1, scale: 1 }, options),
    ];
    return () => {
      for (const control of controls) control.stop();
    };
  }, [reduced, inView, delay]);

  return (
    <span ref={rootRef} className="inline-grid justify-items-end">
      <span ref={fromRef} aria-hidden="true" className="[grid-area:1/1]" style={{ opacity: 0 }}>
        <StatusChip {...from} />
      </span>
      <span ref={toRef} className="[grid-area:1/1]">
        <StatusChip {...to} />
      </span>
    </span>
  );
}
