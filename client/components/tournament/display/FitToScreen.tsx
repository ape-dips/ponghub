"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** A small tournament would otherwise blow up past what reads well. */
const MAX_SCALE = 2.5;

/**
 * Lays its content out at its natural size, then scales it to fill the
 * screen: a 4-player bracket and a 32-player one both use the whole TV,
 * whatever its resolution. Hidden until the first measurement, so the board
 * never shows at the wrong size.
 */
export function FitToScreen({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);

  useEffect(() => {
    const box = outer.current;
    const content = inner.current;
    if (!box || !content) return;
    // offsetWidth/Height are the layout size, untouched by the transform.
    // The observer reports once on observe, then on every resize.
    const observer = new ResizeObserver(() => {
      setScale(Math.min(box.clientWidth / content.offsetWidth, box.clientHeight / content.offsetHeight, MAX_SCALE));
    });
    observer.observe(box);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={outer} className="relative h-dvh w-full overflow-hidden">
      <div
        ref={inner}
        className="absolute left-1/2 top-1/2 w-max"
        style={{
          transform: `translate(-50%, -50%) scale(${scale ?? 1})`,
          visibility: scale === null ? "hidden" : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
}
