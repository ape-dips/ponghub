"use client";

import { useEffect, useState } from "react";
import { useLeagueApi } from "@/components/league/useLeague";
import type { Match, PlayerMatchup } from "@/lib/types";
import { isFeatureEnabled } from "@/lib/featureToggles";

const MATCH_TOTALS_ENABLED = isFeatureEnabled("leaderboardMatchTotals");

type MatchupsState = {
  selectedMatchups?: PlayerMatchup[];
  isLoadingMatchups: boolean;
};

export function usePlayerMatchups(
  selectedPlayerId: number | "",
  matches: Match[],
): MatchupsState {
  const api = useLeagueApi();
  const [matchupsByPlayer, setMatchupsByPlayer] = useState<Record<number, PlayerMatchup[]>>({});

  useEffect(() => {
    if (!MATCH_TOTALS_ENABLED || typeof selectedPlayerId !== "number") {
      return;
    }

    let cancelled = false;

    const loadMatchups = async () => {
      try {
        const response = await fetch(`${api}/players/${selectedPlayerId}/matchups`, {
          cache: "no-store",
        });

        const payload = response.ok ? await response.json() : [];
        if (!cancelled) {
          setMatchupsByPlayer((previous) => ({
            ...previous,
            [selectedPlayerId]: Array.isArray(payload) ? (payload as PlayerMatchup[]) : [],
          }));
        }
      } catch {
        if (!cancelled) {
          setMatchupsByPlayer((previous) => ({
            ...previous,
            [selectedPlayerId]: previous[selectedPlayerId] ?? [],
          }));
        }
      }
    };

    loadMatchups();

    return () => {
      cancelled = true;
    };
  }, [api, selectedPlayerId, matches]);

  if (!MATCH_TOTALS_ENABLED) {
    return { selectedMatchups: undefined, isLoadingMatchups: false };
  }

  // Loading until this player's matchups have arrived once; later refetches
  // (when matches change) keep showing the previous list.
  const loaded = typeof selectedPlayerId === "number" ? matchupsByPlayer[selectedPlayerId] : undefined;
  return {
    selectedMatchups: typeof selectedPlayerId === "number" ? loaded ?? [] : undefined,
    isLoadingMatchups: typeof selectedPlayerId === "number" && loaded === undefined,
  };
}
