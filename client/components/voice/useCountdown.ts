"use client";

import { useEffect, useRef, useState } from "react";

const TICK_MS = 100;

/**
 * Counts down from totalMs while running, keeping what's left while paused,
 * and calls onDone once at zero. Returns the milliseconds left.
 */
export function useCountdown(totalMs: number, running: boolean, onDone: () => void): number {
  const [left, setLeft] = useState(totalMs);
  const leftRef = useRef(totalMs);
  const latestOnDone = useRef(onDone);
  useEffect(() => {
    latestOnDone.current = onDone;
  });

  useEffect(() => {
    if (!running || leftRef.current === 0) return;
    const tick = setInterval(() => {
      leftRef.current = Math.max(0, leftRef.current - TICK_MS);
      setLeft(leftRef.current);
      if (leftRef.current === 0) {
        clearInterval(tick);
        latestOnDone.current();
      }
    }, TICK_MS);
    return () => clearInterval(tick);
  }, [running]);

  return left;
}
