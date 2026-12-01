"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

import { useOnceInView } from "./use-once-in-view";

const FORMAT = { money: formatMoney, number: formatNumber } as const;

/** One flip every 70ms; digit n (left to right) settles after 6 + 2n flips. */
const FLIP_MS = 70;
const BASE_FLIPS = 6;
const FLIPS_PER_DIGIT = 2;

type SplitFlapProps = {
  value: number;
  format: keyof typeof FORMAT;
  className?: string;
};

/**
 * A figure on the shop's price board: when it scrolls into view each digit flips through
 * numbers like a split-flap display and settles left to right on the real value. Separators
 * and "đ" stay put. The real value renders on the server and for assistive tech; reduced
 * motion shows it without flipping. Digits are tabular, so the width never changes.
 */
export function SplitFlap({ value, format, className }: SplitFlapProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useOnceInView(ref, 0.6);
  const reduced = useReducedMotion() === true;
  const final = FORMAT[format](value);
  const digitCount = final.replace(/\D/g, "").length;
  const totalFlips = BASE_FLIPS + digitCount * FLIPS_PER_DIGIT;
  /** null: the final value (before flipping and once done). */
  const [flips, setFlips] = useState<number | null>(null);

  useEffect(() => {
    if (!inView || reduced) return;
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      if (count >= totalFlips) {
        window.clearInterval(timer);
        setFlips(null);
      } else {
        setFlips(count);
      }
    }, FLIP_MS);
    return () => window.clearInterval(timer);
  }, [inView, reduced, totalFlips]);

  let digitIndex = -1;
  const cells = [...final].map((char, index) => {
    if (!/\d/.test(char)) return { key: index, char, flip: false };
    digitIndex += 1;
    const settled = flips === null || flips >= BASE_FLIPS + digitIndex * FLIPS_PER_DIGIT;
    const shown = settled ? char : String((Number(char) + flips + digitIndex) % 10);
    return { key: index, char: shown, flip: flips !== null };
  });

  return (
    <span ref={ref} className={cn("inline-flex tabular-nums", className)}>
      <span className="sr-only">{final}</span>
      <span aria-hidden="true" className="inline-flex [perspective:400px]">
        {cells.map((cell) => (
          <span
            key={`${cell.key}-${cell.char}`}
            className={cn("inline-block", cell.flip && "split-flap-cell")}
          >
            {cell.char}
          </span>
        ))}
      </span>
    </span>
  );
}
