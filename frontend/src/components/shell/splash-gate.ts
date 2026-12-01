/**
 * Lets hero animations wait until the landing splash starts rolling up, so they play in
 * front of the user instead of under the shutter. The splash opens the gate when its
 * shutter starts (or on skip/unmount); without a splash the gate is always open.
 */

let playing = false;
const waiters = new Set<() => void>();

/** Called by the splash before the first paint when it is going to play. */
export function closeSplashGate(): void {
  playing = true;
}

/** Called by the splash when its shutter starts rolling up, on skip and on unmount. */
export function openSplashGate(): void {
  if (!playing) return;
  playing = false;
  const pending = [...waiters];
  waiters.clear();
  for (const run of pending) run();
}

/** Runs `run` now, or once the splash gate opens. Returns a function that cancels the wait. */
export function afterSplash(run: () => void): () => void {
  if (!playing) {
    run();
    return () => {};
  }
  waiters.add(run);
  return () => {
    waiters.delete(run);
  };
}
