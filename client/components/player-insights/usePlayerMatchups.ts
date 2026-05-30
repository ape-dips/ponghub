"use client";

import { useEffect, useState } from "react";
import { API_BASE_URL } from "@/lib/config";
import type { MatchRecord, PlayerMatchup } from "@/lib/types";
import { isFeatureEnabled } from "@/lib/featureToggles";

const MATCH_TOTALS_ENABLED = isFeatureEnabled("leaderboardMatchTotals");

type MatchupsState = {
  selectedMatchups?: PlayerMatchup[];
  isLoadingMatchups: boolean;
};

export function usePlayerMatchups(
  selectedPlayerId: number | "",
  matches: MatchRecord[],
): MatchupsState {
  const [matchupsByPlayer, setMatchupsByPlayer] = useState<Record<number, PlayerMatchup[]>>({});
  const [isLoadingMatchups, setIsLoadingMatchups] = useState(false);

  useEffect(() => {
    if (!MATCH_TOTALS_ENABLED || typeof selectedPlayerId !== "number") {
      return;
    }

    let cancelled = false;
    setIsLoadingMatchups(true);

    const loadMatchups = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/players/${selectedPlayerId}/matchups`, {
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
      } finally {
        if (!cancelled) {
          setIsLoadingMatchups(false);
        }
      }
    };

    loadMatchups();

    return () => {
      cancelled = true;
    };
  }, [selectedPlayerId, matches]);

  if (!MATCH_TOTALS_ENABLED) {
    return { selectedMatchups: undefined, isLoadingMatchups: false };
  }

  return {
    selectedMatchups:
      typeof selectedPlayerId === "number" ? matchupsByPlayer[selectedPlayerId] ?? [] : undefined,
    isLoadingMatchups,
  };
}
