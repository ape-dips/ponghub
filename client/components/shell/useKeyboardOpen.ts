"use client";

import { useSyncExternalStore } from "react";

/** The on-screen keyboard takes at least this much of the layout viewport. */
const KEYBOARD_MIN_PX = 150;

function subscribe(onChange: () => void) {
  const viewport = window.visualViewport;
  viewport?.addEventListener("resize", onChange);
  window.addEventListener("resize", onChange);
  return () => {
    viewport?.removeEventListener("resize", onChange);
    window.removeEventListener("resize", onChange);
  };
}

/**
 * Whether the on-screen keyboard is open: the visual viewport is much shorter
 * than the layout viewport. A focused field alone doesn't count, since a
 * field focused by script opens no keyboard.
 */
const snapshot = () => {
  const viewport = window.visualViewport;
  return Boolean(viewport) && window.innerHeight - viewport!.height * viewport!.scale > KEYBOARD_MIN_PX;
};

export function useKeyboardOpen() {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
