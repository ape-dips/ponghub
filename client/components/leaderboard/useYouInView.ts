"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useSignedInUser } from "@/components/auth/AccountContext";
import { useLeagueId } from "@/components/league/useLeague";
import { LEGACY_LEAGUE_ID } from "@/lib/leaguePaths";
import {
  LAST_MATCH_FADE_MS,
  LAST_MATCH_NOTE_MS,
  lastMatchNotePhase,
  pinnedBar,
  yourRowKeys,
  type NotePhase,
} from "@/lib/leaderboardYou";

/** The table, your first row in it and the pinned bar, by id: the bar's link points at the row (#410). */
export const TABLE_ID = "leaderboard-rankings";
export const YOUR_ROW_ID = "leaderboard-you";
export const BAR_ID = "leaderboard-you-bar";

/**
 * Your rows on this Leaderboard (#312): from the session, so only once it has
 * loaded; nothing for signed out or accounts off. `combined`: the combined
 * Leaderboard, a row per league you play in.
 */
export function useYourRowKeys(combined: boolean): Set<string> {
  const user = useSignedInUser();
  const leagueId = useLeagueId() ?? LEGACY_LEAGUE_ID;
  return yourRowKeys(user?.memberships ?? null, combined ? null : leagueId);
}

function subscribeToLayout(callback: () => void) {
  window.addEventListener("scroll", callback, { passive: true });
  window.addEventListener("resize", callback);
  // Show all, the session loading and sorting move rows without a scroll.
  const resizes = new ResizeObserver(callback);
  const table = document.getElementById(TABLE_ID);
  if (table) resizes.observe(table);
  return () => {
    window.removeEventListener("scroll", callback);
    window.removeEventListener("resize", callback);
    resizes.disconnect();
  };
}

function span(element: Element | null) {
  if (!element) return null;
  const { top, bottom, height } = element.getBoundingClientRect();
  return height === 0 ? null : { top, bottom };
}

/**
 * Where your row is, against the screen between the header and the bar's top
 * line. The bar is always laid out (hidden while there's no need for it), so
 * its line is measured, not assumed. The header's height is the page's
 * scroll-padding-top (globals.css).
 */
function readBar(): "up" | "down" | null {
  const table = span(document.getElementById(TABLE_ID));
  const bar = span(document.getElementById(BAR_ID));
  if (!table || !bar) return null;
  const top = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  return pinnedBar({ area: { top, bottom: bar.top }, table, row: span(document.getElementById(YOUR_ROW_ID)) });
}

/** Whether your row is pinned as a bar and which way the row is; null on the server and while your row is on screen. */
export function usePinnedBar(): "up" | "down" | null {
  return useSyncExternalStore(subscribeToLayout, readBar, () => null);
}

/** The note's phase for a match recorded at `at` (ms), kept current by a timer at each change; "gone" on the server. */
export function useNotePhase(at: number | null): NotePhase {
  const subscribe = useCallback(
    (callback: () => void) => {
      if (at === null) return () => {};
      // When the fade starts and when the note goes, a millisecond past each so the phase has changed.
      const now = Date.now();
      const timers = [LAST_MATCH_NOTE_MS - LAST_MATCH_FADE_MS, LAST_MATCH_NOTE_MS]
        .map((ms) => at + ms - now + 1)
        .filter((wait) => wait > 0)
        .map((wait) => window.setTimeout(callback, wait));
      return () => timers.forEach((timer) => window.clearTimeout(timer));
    },
    [at],
  );
  const read = useCallback((): NotePhase => (at === null ? "gone" : lastMatchNotePhase(at, Date.now())), [at]);
  return useSyncExternalStore(subscribe, read, () => "gone");
}
