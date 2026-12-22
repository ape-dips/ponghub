"use client";

import { useMemo } from "react";
import { useIsMounted } from "@/lib/useIsMounted";
import PlayerPairPicker from "@/components/PlayerPairPicker";
import CompareTable from "@/components/compare/CompareTable";
import CompareChart from "@/components/compare/CompareChart";
import type { HeadToHeadStats, Match, MmrConfig, Player } from "@/lib/types";
import { computePlayerInsights } from "@/lib/playerStats";
import { panelStyle } from "@/lib/theme";
import { cn } from "@/lib/utils";

type PlayerCompareClientProps = {
  players: Player[];
  matches: Match[];
  mmrConfig?: MmrConfig;
  /** The server's time (ms), so the last-7-days form reads the same on the server and in the browser. */
  now: number;
  initialPlayerAId?: number;
  initialPlayerBId?: number;
  headToHead: HeadToHeadStats;
};

export default function PlayerCompareClient({
  players,
  matches,
  mmrConfig,
  now,
  initialPlayerAId: playerAId,
  initialPlayerBId: playerBId,
  headToHead,
}: PlayerCompareClientProps) {
  const isMounted = useIsMounted();

  const insightsA = useMemo(
    () => (playerAId != null ? computePlayerInsights(playerAId, players, matches, now, undefined, mmrConfig) : null),
    [playerAId, players, matches, now, mmrConfig],
  );
  const insightsB = useMemo(
    () => (playerBId != null ? computePlayerInsights(playerBId, players, matches, now, undefined, mmrConfig) : null),
    [playerBId, players, matches, now, mmrConfig],
  );

  return (
    <div className="flex flex-col gap-8 md:gap-6">
      <PlayerPairPicker players={players} playerAId={playerAId} playerBId={playerBId} path="/players/compare" />

      {insightsA || insightsB ? (
        <section aria-label="Comparison" className={cn(panelStyle, "min-w-0")}>
          <CompareTable
            a={insightsA}
            b={insightsB}
            headToHead={{
              aWins: headToHead.playerOneWins ?? 0,
              bWins: headToHead.playerTwoWins ?? 0,
              total: headToHead.totalMatches ?? 0,
            }}
            mmrConfig={mmrConfig}
          />
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">Pick two players to compare.</p>
      )}

      <CompareChart
        historyA={insightsA?.eloHistory ?? []}
        historyB={insightsB?.eloHistory ?? []}
        nameA={insightsA?.player.name ?? "Player A"}
        nameB={insightsB?.player.name ?? "Player B"}
        isMounted={isMounted}
      />
    </div>
  );
}
