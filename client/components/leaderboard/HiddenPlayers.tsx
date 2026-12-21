"use client";

import { useLeaderboardFilters } from "./useLeaderboardFilters";

const SHOW_ALL =
  "min-h-11 rounded-sm font-semibold text-highlight underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring lg:min-h-6";

/**
 * The display settings are remembered for a year, so say when they hide
 * anyone: "3 players hidden · Show hidden". With everyone hidden it replaces
 * the table.
 */
export default function HiddenPlayers({ hiddenCount, shownCount }: { hiddenCount: number; shownCount: number }) {
  const { showAll } = useLeaderboardFilters();
  if (hiddenCount === 0) return null;
  const button = (
    <button type="button" onClick={showAll} className={SHOW_ALL}>
      Show hidden
    </button>
  );
  if (shownCount === 0) {
    return (
      <p className="flex flex-wrap items-center gap-x-2 py-4 text-sm text-muted-foreground">
        No players match the display settings. {button}
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
      <span>
        <span className="font-stats">{hiddenCount}</span> {hiddenCount === 1 ? "player" : "players"} hidden
      </span>
      <span aria-hidden="true">·</span>
      {button}
    </p>
  );
}
