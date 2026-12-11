"use client";

import { useEffect, useRef } from "react";

const rowActions = (matchId: number) =>
  document.querySelector<HTMLElement>(`[data-match-actions="${matchId}"]`);

/**
 * Puts focus back on a history row's actions button after its edit form closes
 * or a match is deleted (#297), so the keyboard never drops to <body>. The
 * button may only exist after the next render (a row in edit mode has none),
 * so the request waits until it does. `null` means no row is left to go to:
 * focus goes to the first filter instead.
 */
export function useRowFocus() {
  const pending = useRef<number | null | undefined>(undefined);

  const flush = () => {
    if (pending.current === undefined) return;
    const target =
      pending.current === null
        ? document.querySelector<HTMLElement>('[role="search"][aria-label="Filter matches"] input')
        : rowActions(pending.current);
    if (!target) return;
    pending.current = undefined;
    target.focus();
  };

  // After every render: the button the request waits for may have just appeared.
  useEffect(flush);

  return (matchId: number | null) => {
    pending.current = matchId;
    flush();
  };
}
