"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * True once `ref` has scrolled into view (and stays true). Without IntersectionObserver
 * (tests, old browsers) it is true from the start, so content is never left hidden.
 */
export function useOnceInView(ref: RefObject<Element | null>, amount = 0.2): boolean {
  const [inView, setInView] = useState(() => typeof IntersectionObserver === "undefined");

  useEffect(() => {
    const el = ref.current;
    if (inView || !el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: amount },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, amount, inView]);

  return inView;
}
