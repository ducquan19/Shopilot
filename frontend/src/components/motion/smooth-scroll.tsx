"use client";

import Lenis from "lenis";
import { cubicBezier } from "motion/react";
import { useEffect } from "react";

import { EASE_BOARD, SCROLL_DURATION } from "@/lib/motion";

/**
 * Inertia scrolling for Trang chủ (Lenis): wheel and anchor scrolls glide with the board
 * easing instead of jumping. The page still scrolls the window natively, so sticky elements,
 * scroll-linked motion and IntersectionObserver keep working. Reduced motion: Lenis tracks
 * the input 1:1 (respectReducedMotion). Touch keeps the device's own scrolling.
 */
export function SmoothScroll() {
  useEffect(() => {
    // Lenis reads prefers-reduced-motion; without matchMedia keep native scrolling.
    if (typeof window.matchMedia !== "function") return;
    const lenis = new Lenis({
      autoRaf: true,
      lerp: 0,
      duration: SCROLL_DURATION,
      easing: cubicBezier(...EASE_BOARD),
      anchors: true,
      respectReducedMotion: true,
    });
    return () => lenis.destroy();
  }, []);

  return null;
}
