"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";

/**
 * Section wrapper that fades up once when it scrolls into view. Content stays visible
 * without JavaScript and with reduced motion (globals.css → [data-reveal]).
 */
export function Reveal(props: ComponentProps<"section">) {
  const ref = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    el.dataset.reveal = "pending";
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          el.dataset.reveal = "shown";
          observer.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return <section ref={ref} {...props} />;
}
