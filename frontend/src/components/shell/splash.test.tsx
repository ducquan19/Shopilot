import { act, fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { Splash } from "./splash";

function overlay(container: HTMLElement): HTMLElement | null {
  return container.querySelector(".splash");
}

/**
 * jsdom has no AnimationEvent, so React listens for the vendor-prefixed name there
 * (browsers get the standard "animationend").
 */
function endAnimation(el: Element): void {
  fireEvent(el, new Event("webkitAnimationEnd", { bubbles: true }));
}

describe("Splash", () => {
  it("plays on every mount, with no once-per-session memory", () => {
    const first = render(<Splash />);
    expect(overlay(first.container)).toHaveAttribute("data-state", "play");
    first.unmount();

    const second = render(<Splash />);
    expect(overlay(second.container)).toHaveAttribute("data-state", "play");
  });

  test.each([
    ["click-anywhere", (el: HTMLElement) => fireEvent.click(el)],
    ["any-key", () => fireEvent.keyDown(window, { key: "a" })],
    ["skip-button", () => fireEvent.click(screen.getByRole("button", { name: "Bỏ qua" }))],
  ])("%s skips it and it unmounts when the shutter finishes", (_id, skip) => {
    const { container } = render(<Splash />);
    const el = overlay(container);
    if (!el) throw new Error("splash not rendered");

    skip(el);
    expect(el).toHaveAttribute("data-state", "skip");

    endAnimation(el);
    expect(overlay(container)).toBeNull();
  });

  it("ignores animationend bubbling from the letters", () => {
    const { container } = render(<Splash />);
    const letter = container.querySelector(".splash-letter");
    if (!letter) throw new Error("letters not rendered");

    endAnimation(letter);
    expect(overlay(container)).not.toBeNull();
  });

  it("unmounts by itself if animationend never arrives", () => {
    vi.useFakeTimers();
    const { container } = render(<Splash />);
    act(() => vi.advanceTimersByTime(3000));
    expect(overlay(container)).toBeNull();
    vi.useRealTimers();
  });
});
