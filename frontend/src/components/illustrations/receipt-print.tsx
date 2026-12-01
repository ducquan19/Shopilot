"use client";

import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";

import { EASE_BOARD } from "@/lib/motion";

/** Paper height in viewBox units; it starts hidden above the printer slot. */
const PAPER = 182;
/** Printing advances in three line feeds, then the receipt rests and is torn off. */
const FEEDS = [0, 0.33, 0.33, 0.66, 0.66, 1, 1, 1];
const FEED_TIMES = [0, 0.12, 0.2, 0.32, 0.4, 0.52, 0.9, 1];
const CYCLE = 6;

/** Zigzag tear edge along the bottom of the paper, from right to left. */
function tearEdge(left: number, right: number, y: number, tooth = 6.5): string {
  let d = "";
  let up = true;
  for (let x = right - tooth; x >= left; x -= tooth) {
    d += ` L${x} ${up ? y + 6 : y}`;
    up = !up;
  }
  return d;
}

const PAPER_PATH = `M14 ${-PAPER} H106 V-6${tearEdge(14, 106, -6)} L14 -6 Z`;

/**
 * A receipt printing out of a counter printer (theme "Giấy hóa đơn"): the paper feeds out in
 * three steps — header, items, then the total in ember — rests, fades and prints again. Only
 * transform/opacity animate. Reduced motion: the printed receipt, still. Decorative only.
 */
export function ReceiptPrint({ className }: { className?: string }) {
  const reduced = useReducedMotion() === true;
  const clipId = useId();

  return (
    <svg
      viewBox="0 0 120 200"
      fill="none"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={10} width={120} height={200} />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        <motion.g
          initial={{ y: reduced ? PAPER : 0, opacity: 1 }}
          animate={
            reduced
              ? { y: PAPER, opacity: 1 }
              : {
                  y: FEEDS.map((feed) => feed * PAPER),
                  opacity: [1, 1, 1, 1, 1, 1, 1, 0],
                }
          }
          transition={
            reduced
              ? { duration: 0 }
              : {
                  duration: CYCLE,
                  times: FEED_TIMES,
                  ease: EASE_BOARD,
                  repeat: Infinity,
                  repeatDelay: 0.4,
                }
          }
        >
          <path d={PAPER_PATH} strokeWidth={1.5} className="fill-surface stroke-outline-strong" />
          {/* header */}
          <path d="M40 -160H80" strokeWidth={3} className="stroke-on-surface" />
          <path d="M48 -150H72" strokeWidth={1.5} className="stroke-outline-strong" />
          {/* items: name … amount */}
          {[-128, -114, -100].map((y) => (
            <g key={y}>
              <path d={`M24 ${y}H60`} strokeWidth={1.5} className="stroke-outline-strong" />
              <path d={`M78 ${y}H96`} strokeWidth={1.5} className="stroke-on-surface" />
            </g>
          ))}
          <path
            d="M24 -86H96"
            strokeWidth={1}
            strokeDasharray="3 3"
            className="stroke-outline-strong"
          />
          {/* total, in ember */}
          <text
            x={96}
            y={-67}
            textAnchor="end"
            // viewBox units: part of the drawing's geometry, scales with it
            fontSize={9}
            className="fill-primary font-mono font-semibold"
          >
            421.295.000đ
          </text>
          {/* barcode */}
          {[30, 33, 38, 41, 43, 48, 52, 55, 60, 62, 67, 71, 74, 79, 82, 86, 90].map((x, index) => (
            <path
              key={x}
              d={`M${x} -44V-24`}
              strokeWidth={index % 3 === 0 ? 2 : 1}
              strokeLinecap="butt"
              className="stroke-on-surface"
            />
          ))}
        </motion.g>
      </g>

      {/* printer slot */}
      <path d="M6 9H114" strokeWidth={4} className="stroke-on-surface" />
    </svg>
  );
}
