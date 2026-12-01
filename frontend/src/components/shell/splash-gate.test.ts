import { vi } from "vitest";

import { afterSplash, closeSplashGate, openSplashGate } from "./splash-gate";

describe("splash gate", () => {
  it("runs at once when no splash is playing", () => {
    const run = vi.fn();
    afterSplash(run);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("waits while the splash plays and runs once when it opens", () => {
    const run = vi.fn();
    closeSplashGate();
    afterSplash(run);
    expect(run).not.toHaveBeenCalled();
    openSplashGate();
    openSplashGate();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("drops a cancelled wait", () => {
    const run = vi.fn();
    closeSplashGate();
    const cancel = afterSplash(run);
    cancel();
    openSplashGate();
    expect(run).not.toHaveBeenCalled();
  });
});
