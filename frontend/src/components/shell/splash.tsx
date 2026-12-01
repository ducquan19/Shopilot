"use client";

import { useEffect, useLayoutEffect, useState } from "react";

import { cn } from "@/lib/utils";

import { LOCKUP, LogoMark } from "./logo";
import { closeSplashGate, openSplashGate } from "./splash-gate";
import { TAGLINE } from "./tagline";

const SHO = ["S", "h", "o"] as const;
const ILOT = ["i", "l", "o", "t"] as const;

/** Safety net: unmount even if animationend fired before hydration (> 2.7s CSS timeline). */
const FALLBACK_MS = 3000;
/** When the shutter starts rolling up (globals.css → .splash, 2150ms). */
const SHUTTER_START_MS = 2150;

/**
 * Landing intro (~2.7s), every time Trang chủ loads:
 *  1. the bag mark appears and "Shopilot" lights up letter by letter;
 *  2. the shared "p" duplicates: a copy slides out of it, grows into a capital "P" and pushes
 *     "ilot" aside, so the name opens into "Shop Pilot" (the original "p" turns ink and joins
 *     "Shop", the new "P" stays ember and leads "Pilot");
 *  3. an ember line draws underneath and the tagline lights up below it, then the roller
 *     shutter rolls up into the hero.
 * Timing is pure CSS (globals.css → .splash), so it also ends without JavaScript.
 * A click anywhere, any key or "Bỏ qua" skips it; reduced motion never shows it.
 */
export function Splash() {
  const [state, setState] = useState<"play" | "skip" | "done">("play");

  // Hold hero animations until the shutter starts rolling up (reduced motion: no splash).
  useLayoutEffect(() => {
    if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) closeSplashGate();
    const timer = window.setTimeout(openSplashGate, SHUTTER_START_MS);
    return () => {
      window.clearTimeout(timer);
      openSplashGate();
    };
  }, []);

  useEffect(() => {
    if (state !== "play") openSplashGate();
  }, [state]);

  useEffect(() => {
    const skip = () => setState((s) => (s === "play" ? "skip" : s));
    window.addEventListener("keydown", skip);
    const timer = window.setTimeout(() => setState("done"), FALLBACK_MS);
    return () => {
      window.removeEventListener("keydown", skip);
      window.clearTimeout(timer);
    };
  }, []);

  if (state === "done") return null;

  return (
    <div
      className="splash"
      data-state={state}
      onClick={() => setState("skip")}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) setState("done");
      }}
    >
      <div aria-hidden="true" className="flex flex-col items-stretch gap-lg">
        <div className={cn(LOCKUP.root, "text-wordmark")}>
          <LogoMark className={cn(LOCKUP.mark, "splash-mark")} />
          <p className={cn(LOCKUP.word, "whitespace-nowrap")}>
            {SHO.map((letter, i) => (
              <span
                key={i}
                className="splash-letter text-logo-body"
                style={{ ["--i" as string]: i }}
              >
                {letter}
              </span>
            ))}
            <span className="splash-letter splash-p" style={{ ["--i" as string]: 3 }}>
              p
            </span>
            <span className="splash-split">
              <span className="splash-split-inner">
                <span className="splash-ghost">p</span>
                <span className="splash-cap">P</span>
              </span>
            </span>
            {ILOT.map((letter, i) => (
              <span
                key={i}
                className="splash-letter text-logo-pilot"
                style={{ ["--i" as string]: i + 4 }}
              >
                {letter}
              </span>
            ))}
          </p>
        </div>
        <span className="splash-line" />
        <p className="splash-tagline text-center text-label-md tracking-[0.18em] text-on-surface-muted uppercase">
          {TAGLINE}
        </p>
      </div>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setState("skip");
        }}
        className="absolute right-lg bottom-lg cursor-pointer rounded-md border border-outline-strong px-md py-sm text-label-md text-on-surface-muted transition-colors hover:text-on-surface"
      >
        Bỏ qua
      </button>
    </div>
  );
}
