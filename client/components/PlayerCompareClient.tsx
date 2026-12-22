"use client";

import { useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useIsMounted } from "@/lib/useIsMounted";
import PlayerSearchSelect from "@/components/PlayerSearchSelect";
import CompareTable from "@/components/compare/CompareTable";
import CompareChart from "@/components/compare/CompareChart";
import type { HeadToHeadStats, Match, MmrConfig, Player } from "@/lib/types";
import { computePlayerInsights } from "@/lib/playerStats";
import { panelStyle } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { useLeagueHref } from "@/components/league/useLeague";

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
  const toHref = useLeagueHref();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isMounted = useIsMounted();

  const insightsA = useMemo(
    () => (playerAId != null ? computePlayerInsights(playerAId, players, matches, now, undefined, mmrConfig) : null),
    [playerAId, players, matches, now, mmrConfig],
  );
  const insightsB = useMemo(
    () => (playerBId != null ? computePlayerInsights(playerBId, players, matches, now, undefined, mmrConfig) : null),
    [playerBId, players, matches, now, mmrConfig],
  );

  const choose = (key: "a" | "b") => (value: number | "") => {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (typeof value === "number") params.set(key, String(value));
    else params.delete(key);
    router.push(toHref(`/players/compare?${params.toString()}`), { scroll: false });
  };

  const selector = (key: "a" | "b", label: string, value: number | undefined, other: number | undefined) => (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="text-sm text-muted-foreground" aria-hidden="true">
        {label}
      </span>
      <PlayerSearchSelect
        players={players}
        value={value ?? ""}
        onChange={choose(key)}
        ariaLabel={label}
        allowEmptyOption
        // The other side's player can't be compared with themselves.
        excludedIds={other != null ? [other] : undefined}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-8 md:gap-6">
      <div className="flex flex-col gap-3 sm:flex-row">
        {selector("a", "Player A", playerAId, playerBId)}
        {selector("b", "Player B", playerBId, playerAId)}
      </div>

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
