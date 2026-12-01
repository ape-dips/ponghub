// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useKeyboardOpen } from "@/components/shell/useKeyboardOpen";

/** A stand-in for window.visualViewport: jsdom has none. */
class FakeViewport extends EventTarget {
  height = 844;
  scale = 1;
  resize(height: number, scale = 1) {
    this.height = height;
    this.scale = scale;
    this.dispatchEvent(new Event("resize"));
  }
}

let viewport: FakeViewport;

beforeEach(() => {
  viewport = new FakeViewport();
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
  Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
});

afterEach(() => {
  Object.defineProperty(window, "visualViewport", { configurable: true, value: undefined });
});

describe("useKeyboardOpen", () => {
  it("is false while the visual viewport fills the screen", () => {
    const { result } = renderHook(() => useKeyboardOpen());
    expect(result.current).toBe(false);
  });

  it("turns true when the keyboard takes the bottom of the screen, and false when it closes", () => {
    const { result } = renderHook(() => useKeyboardOpen());
    act(() => viewport.resize(500));
    expect(result.current).toBe(true);
    act(() => viewport.resize(844));
    expect(result.current).toBe(false);
  });

  it("ignores pinch zoom, which shrinks the visual viewport by its scale", () => {
    const { result } = renderHook(() => useKeyboardOpen());
    act(() => viewport.resize(422, 2));
    expect(result.current).toBe(false);
  });

  it("ignores small changes such as the browser's toolbar collapsing", () => {
    const { result } = renderHook(() => useKeyboardOpen());
    act(() => viewport.resize(760));
    expect(result.current).toBe(false);
  });

  it("is false without visualViewport support", () => {
    Object.defineProperty(window, "visualViewport", { configurable: true, value: undefined });
    const { result } = renderHook(() => useKeyboardOpen());
    expect(result.current).toBe(false);
  });
});
