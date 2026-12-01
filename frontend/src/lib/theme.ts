export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "shopilot:theme";

/**
 * Inline script for <head>: applies the saved theme (or the OS preference) before first
 * paint so the page never flashes the wrong colors. Kept dependency-free on purpose.
 */
export const THEME_INIT_SCRIPT = `try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}`;

export function readTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
}

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Switch theme with motion: where the View Transitions API exists, the new theme spreads
 * as a circle from `origin` (the toggle) over the old one; elsewhere colors cross-fade
 * (globals.css → html[data-theme-fading]). Reduced motion switches instantly.
 */
export function switchTheme(theme: Theme, origin?: { x: number; y: number }): void {
  const root = document.documentElement;
  if (prefersReducedMotion()) {
    applyTheme(theme);
    return;
  }

  if (typeof document.startViewTransition === "function") {
    const x = origin?.x ?? window.innerWidth / 2;
    const y = origin?.y ?? 0;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );
    const transition = document.startViewTransition(() => applyTheme(theme));
    transition.ready.then(
      () => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          {
            duration: 560,
            easing: getComputedStyle(root).getPropertyValue("--ease-board").trim() || "ease-out",
            pseudoElement: "::view-transition-new(root)",
          },
        );
      },
      () => {
        // Transition skipped (e.g. tab hidden): the theme is already applied.
      },
    );
    return;
  }

  root.dataset.themeFading = "";
  applyTheme(theme);
  window.setTimeout(() => delete root.dataset.themeFading, 320);
}

/** Subscribe to theme changes made anywhere (toggle, another tab via storage event). */
export function subscribeTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    if (event.newValue === "light" || event.newValue === "dark") {
      document.documentElement.dataset.theme = event.newValue;
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    observer.disconnect();
    window.removeEventListener("storage", onStorage);
  };
}
