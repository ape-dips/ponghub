"use client";

import type { MmrConfig } from "@/lib/types";
import LeaderboardRow from "./LeaderboardRow";
import type { LeaderboardRowData } from "./types";

type LeaderboardTableProps = {
  rows: LeaderboardRowData[];
  totalsVisible: boolean;
  streakThreshold: number;
  lastPlayedCutoff: number;
  seasonWinsByPlayerId: Record<number, number[]>;
  mmrConfig?: MmrConfig;
};

const headClass = "py-2 font-stats text-xs font-medium uppercase tracking-widest text-muted-foreground";

/**
 * Phones get rank, player and ELO (with the week's trend under it). Wider
 * screens add win rate, the 7-day change, recent form and, when enabled, totals.
 */
export default function LeaderboardTable({
  rows,
  totalsVisible,
  streakThreshold,
  lastPlayedCutoff,
  seasonWinsByPlayerId,
  mmrConfig,
}: LeaderboardTableProps) {
  if (rows.length === 0) {
    return <p className="py-6 text-sm text-muted-foreground">No matches recorded yet.</p>;
  }

  return (
    <table className="w-full table-fixed" id="leaderboard-rankings">
      <thead className="border-b border-border">
        <tr className={headClass}>
          <th scope="col" className="w-10 pl-1 pr-2 text-center sm:w-16 sm:px-3">
            <span className="sr-only sm:not-sr-only">Rank</span>
            <span aria-hidden="true" className="sm:hidden">#</span>
          </th>
          <th scope="col" className="pr-2 text-left sm:px-3">Player</th>
          <th scope="col" className="hidden w-32 px-3 text-left lg:table-cell">Form</th>
          {totalsVisible ? (
            <>
              <th scope="col" className="hidden w-20 px-3 text-right lg:table-cell">Played</th>
              <th scope="col" className="hidden w-16 px-3 text-right lg:table-cell">Won</th>
              <th scope="col" className="hidden w-16 px-3 text-right lg:table-cell">Lost</th>
            </>
          ) : null}
          <th scope="col" className="hidden w-28 px-3 text-right sm:table-cell">Win rate</th>
          <th scope="col" className="hidden w-20 px-3 text-right md:table-cell">
            <abbr title="ELO change over the last 7 days" className="no-underline">7d</abbr>
          </th>
          <th scope="col" className="w-20 pl-2 pr-1 text-right sm:w-24 sm:px-3">ELO</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map((row, index) => {
          const lastPlayed = row.lastPlayedAt ? new Date(row.lastPlayedAt).getTime() : null;
          const recentlyActive = lastPlayed !== null && lastPlayed >= lastPlayedCutoff;
          return (
            <LeaderboardRow
              key={row.id}
              row={row}
              rank={index + 1}
              onHotStreak={row.currentWinStreak >= streakThreshold && recentlyActive}
              seasonWins={seasonWinsByPlayerId[row.id] ?? []}
              totalsVisible={totalsVisible}
              mmrConfig={mmrConfig}
            />
          );
        })}
      </tbody>
    </table>
  );
}
