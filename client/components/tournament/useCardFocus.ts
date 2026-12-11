"use client";

import { useRef } from "react";

const shown = (element: HTMLElement) => element.isConnected && element.getClientRects().length > 0;

/**
 * Focus for the record dialog: it opens from a match card and isn't a Radix
 * trigger, so nothing puts focus back when it closes (#297). `remember()` keeps
 * the card that opened it; `restore()` focuses it again, or, when saving took
 * that card away (the "Up next" list moves on), the same match's card in the
 * bracket that is on screen.
 */
export function useCardFocus() {
  const opener = useRef<HTMLElement | null>(null);

  const remember = () => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };

  const restore = (matchId: string) => {
    const element = opener.current;
    opener.current = null;
    if (element && shown(element)) {
      element.focus();
      return;
    }
    const cards = document.querySelectorAll<HTMLElement>(`button[data-match-id="${CSS.escape(matchId)}"]`);
    Array.from(cards).find(shown)?.focus();
  };

  return { remember, restore };
}
