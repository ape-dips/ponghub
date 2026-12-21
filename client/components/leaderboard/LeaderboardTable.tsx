"use client";

import { useRef, useState } from "react";
import type { MmrConfig } from "@/lib/types";
import { leaderboardRowKey, type CombinedLeague } from "@/lib/leaderboardRows";
import { useSignedInUser } from "@/components/auth/AccountContext";
import { useLeagueId } from "@/components/league/useLeague";
import { LEGACY_LEAGUE_ID } from "@/lib/leaguePaths";
import { phoneShownKeys, yourRowKeys } from "@/lib/leaderboardYou";
import { DEFAULT_SORT, nextSort, sortRows, type SortKey } from "@/lib/leaderboardSort";
import { cn } from "@/lib/utils";
import LeaderboardRow from "./LeaderboardRow";
import SortHeader from "./SortHeader";
import type { LeaderboardRowData } from "./types";

type LeaderboardTableProps = {
  rows: LeaderboardRowData[];
  totalsVisible: boolean;
  streakThreshold: number;
  lastPlayedCutoff: number;
  /** Past seasons won, by row key (leaderboardRowKey). */
  seasonWinsByPlayerId: Record<string, number[]>;
  mmrConfig?: MmrConfig;
  /** The combined Leaderboard (#333): every league in it, for the League column and each league's tiers. */
  leagues?: CombinedLeague[];
};

/** Phones show this many rows until "Show all", so recent matches sit near the top (and your own row, after them, #312). */
export const PHONE_TOP = 10;

const headClass = "font-stats text-xs uppercase tracking-widest text-muted-foreground [&>th]:py-2 [&>th]:font-medium";

/**
 * Phones get rank, player and ELO (with the 7-day trend under it), the top 10
 * first. Wider screens add win rate and the 7-day change; from `xl`, beside
 * the side column, recent form and, when enabled, totals. From `lg` the
 * headers sort the table.
 */
export default function LeaderboardTable({
  rows,
  totalsVisible,
  streakThreshold,
  lastPlayedCutoff,
  seasonWinsByPlayerId,
  mmrConfig,
  leagues,
}: LeaderboardTableProps) {
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [expanded, setExpanded] = useState(false);
  const tableRef = useRef<HTMLTableElement>(null);
  // Collapsing a long list would leave a phone far down the page (Safari has no scroll anchoring), so go back to the table.
  const toggleExpanded = () => {
    if (expanded) tableRef.current?.scrollIntoView({ block: "start" });
    setExpanded(!expanded);
  };
  const onSort = (key: SortKey) => setSort((current) => nextSort(current, key));
  const sorted = sortRows(rows, sort);
  // Your own row (#312): from the session, so only once it has loaded; nothing for signed out or accounts off.
  const user = useSignedInUser();
  const leagueId = useLeagueId() ?? LEGACY_LEAGUE_ID;
  const yours = yourRowKeys(user?.memberships ?? null, leagues ? null : leagueId);
  const phoneShown = phoneShownKeys(sorted.map(leaderboardRowKey), yours, PHONE_TOP);
  const header = { sort, onSort };
  const mmrByLeague = new Map(leagues?.map((league) => [league.id, league.mmrConfig ?? undefined]));

  return (
    <>
      <table ref={tableRef} className="w-full table-fixed" id="leaderboard-rankings">
        <thead className="border-b border-border">
          <tr className={headClass}>
            <th scope="col" className="w-10 pl-1 pr-2 text-center sm:w-14 sm:px-3">
              <span aria-hidden="true">#</span>
              <span className="sr-only">Rank</span>
            </th>
            <SortHeader {...header} label="Player" sortKey="name" align="left" className="pr-2 sm:px-3" />
            {leagues ? <th scope="col" className="hidden w-36 px-3 text-left lg:table-cell xl:w-48">League</th> : null}
            <th scope="col" className="hidden w-32 px-3 text-left xl:table-cell">Form</th>
            {totalsVisible ? (
              <>
                <SortHeader {...header} label="Played" sortKey="played" className="hidden w-20 px-3 xl:table-cell" />
                <SortHeader {...header} label="Won" sortKey="wins" className="hidden w-16 px-3 xl:table-cell" />
                <SortHeader {...header} label="Lost" sortKey="losses" className="hidden w-16 px-3 xl:table-cell" />
              </>
            ) : null}
            <SortHeader {...header} label="Win rate" sortKey="winRate" className="hidden w-28 px-3 sm:table-cell" />
            <SortHeader
              {...header}
              label="7 days"
              sortKey="eloDelta7d"
              title="ELO change over the last 7 days"
              className="hidden w-24 px-3 md:table-cell"
            />
            <SortHeader {...header} label="ELO" sortKey="rating" className="w-20 pl-2 pr-1 sm:w-24 sm:px-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {sorted.map((row) => {
            const key = leaderboardRowKey(row);
            const lastPlayed = row.lastPlayedAt ? new Date(row.lastPlayedAt).getTime() : null;
            const recentlyActive = lastPlayed !== null && lastPlayed >= lastPlayedCutoff;
            return (
              <LeaderboardRow
                key={key}
                row={row}
                isYou={yours.has(key)}
                className={cn(!phoneShown.has(key) && !expanded && "max-sm:hidden")}
                onHotStreak={row.currentWinStreak >= streakThreshold && recentlyActive}
                seasonWins={seasonWinsByPlayerId[key] ?? []}
                totalsVisible={totalsVisible}
                mmrConfig={row.league && leagues ? mmrByLeague.get(row.league.id) : mmrConfig}
                showLeague={leagues !== undefined}
              />
            );
          })}
        </tbody>
      </table>
      {rows.length > PHONE_TOP ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="leaderboard-rankings"
          onClick={toggleExpanded}
          className="flex min-h-11 w-full items-center justify-center rounded-md border border-border text-sm font-semibold text-foreground outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
        >
          {expanded ? `Show top ${PHONE_TOP}` : `Show all ${rows.length} players`}
        </button>
      ) : null}
    </>
  );
}
