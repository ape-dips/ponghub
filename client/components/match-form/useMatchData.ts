"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLeagueApi } from "@/components/league/useLeague";
import { calculateEloRatings } from "@/lib/elo";
import { recentOpponents, recentPlayers } from "@/lib/recentPlayers";
import type { Match, MmrConfig, Player } from "@/lib/types";

export type Ratings = Record<number, number>;

/** Fetches every match and replays ELO from it, like the Leaderboard does. */
async function fetchRatings(api: string, players: Player[], mmrConfig?: MmrConfig): Promise<{ ratings: Ratings; matches: Match[] }> {
  try {
    const response = await fetch(`${api}/matches`, { cache: "no-store" });
    if (!response.ok) return { ratings: {}, matches: [] };
    const matches: Match[] = await response.json();
    return { ratings: Object.fromEntries(calculateEloRatings(players, matches, mmrConfig)), matches };
  } catch {
    return { ratings: {}, matches: [] };
  }
}

/**
 * The match list behind the record-match form: current ratings, who played
 * lately (recent players first in the pickers) and nemesis streaks.
 */
export function useMatchData(players: Player[], mmrConfig: MmrConfig | undefined, playerOneId: number | "") {
  const api = useLeagueApi();
  const [ratings, setRatings] = useState<Ratings>({});
  const [matches, setMatches] = useState<Match[]>([]);

  const load = useCallback(() => fetchRatings(api, players, mmrConfig), [api, players, mmrConfig]);

  useEffect(() => {
    let active = true;
    load().then((result) => {
      if (!active) return;
      setRatings(result.ratings);
      setMatches(result.matches);
    });
    return () => {
      active = false;
    };
  }, [load]);

  /** Reloads after a write; returns the ratings before and after. */
  const reload = useCallback(async () => {
    const before = ratings;
    const result = await load();
    setMatches(result.matches);
    if (Object.keys(result.ratings).length > 0) setRatings(result.ratings);
    return { before, after: result.ratings };
  }, [load, ratings]);

  /** True when `playerId` lost the last three or more meetings with `opponentId`. */
  const isNemesisOf = useCallback(
    (playerId: number, opponentId: number) => {
      const meetings = matches
        .filter((m) => m.playerIds.includes(playerId) && m.playerIds.includes(opponentId))
        .toSorted((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt));
      let losses = 0;
      for (const match of meetings) {
        if (match.winnerId === playerId) return false;
        losses += 1;
        if (losses >= 3) return true;
      }
      return false;
    },
    [matches],
  );

  const recentForPlayerOne = useMemo(() => recentPlayers(matches), [matches]);
  const recentForPlayerTwo = useMemo(
    () => (typeof playerOneId === "number" ? recentOpponents(matches, playerOneId) : recentForPlayerOne),
    [matches, playerOneId, recentForPlayerOne],
  );

  return { ratings, reload, isNemesisOf, recentForPlayerOne, recentForPlayerTwo };
}
