"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useIsMounted } from "@/lib/useIsMounted";
import PlayerSearchSelect from "@/components/PlayerSearchSelect";
import type { Match, MmrConfig, Player } from "@/lib/types";
import { computePlayerInsights } from "@/lib/playerStats";
import { getRatingTier } from "@/lib/ratingTiers";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { usePlayerMatchups } from "@/components/player-insights/usePlayerMatchups";
import InsightsSummary from "@/components/player-insights/InsightsSummary";
import EloHistoryPanel from "@/components/player-insights/EloHistoryPanel";
import ActivityPanels from "@/components/player-insights/ActivityPanels";
import HeadToHeadLedger, { type HeadToHeadSortKey } from "@/components/player-insights/HeadToHeadLedger";

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

const HEAD_TO_HEAD_ENABLED = isFeatureEnabled("headToHeadTab");
const MATCH_TOTALS_VISIBLE = isFeatureEnabled("leaderboardMatchTotals");

type PlayerInsightsProps = {
  players: Player[];
  matches: Match[];
  mmrConfig?: MmrConfig;
  /** The server's time (ms), so the last-7-days form reads the same on the server and in the browser. */
  now: number;
  initialPlayerId?: number;
  initialHeadToHeadSort?: HeadToHeadSortKey;
};

/** Without match totals the ledger only has a win rate column, so it can only sort by that. */
const resolveSort = (requested?: HeadToHeadSortKey): HeadToHeadSortKey => {
  if (!MATCH_TOTALS_VISIBLE) return "winRate";
  return requested ?? "games";
};

export default function PlayerInsights({
  players,
  matches,
  mmrConfig,
  now,
  initialPlayerId,
  initialHeadToHeadSort,
}: PlayerInsightsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isMounted = useIsMounted();
  const sortedPlayers = useMemo(() => players.toSorted((a, b) => collator.compare(a.name, b.name)), [players]);
  const fallbackPlayerId = sortedPlayers[0]?.id ?? "";

  const [selectedPlayerId, setSelectedPlayerId] = useState<number | "">(() =>
    typeof initialPlayerId === "number" && sortedPlayers.some((player) => player.id === initialPlayerId)
      ? initialPlayerId
      : fallbackPlayerId,
  );

  // Follow the URL when it names another player (back/forward, links in the ledger).
  useEffect(() => {
    if (typeof initialPlayerId !== "number" || !sortedPlayers.some((player) => player.id === initialPlayerId)) return;
    const timeoutId = window.setTimeout(() => setSelectedPlayerId(initialPlayerId), 0);
    return () => window.clearTimeout(timeoutId);
  }, [initialPlayerId, sortedPlayers]);

  // Fall back to the first player when the selected one disappears.
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setSelectedPlayerId((previous) =>
        typeof previous === "number" && sortedPlayers.some((player) => player.id === previous) ? previous : fallbackPlayerId,
      );
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [sortedPlayers, fallbackPlayerId]);

  const handlePlayerChange = (value: number | "") => {
    setSelectedPlayerId(value);
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (typeof value === "number") params.set("player", String(value));
    else params.delete("player");
    const queryString = params.toString();
    router.replace(queryString ? `${pathname}?${queryString}` : pathname, { scroll: false });
  };

  const { selectedMatchups, isLoadingMatchups } = usePlayerMatchups(selectedPlayerId, matches);

  const insights = useMemo(
    () =>
      typeof selectedPlayerId === "number"
        ? computePlayerInsights(selectedPlayerId, players, matches, now, selectedMatchups, mmrConfig)
        : null,
    [selectedPlayerId, players, matches, selectedMatchups, now, mmrConfig],
  );

  if (players.length === 0) {
    return <p className="text-sm text-muted-foreground">No players yet.</p>;
  }

  return (
    <div className="flex flex-col gap-8 md:gap-6">
      <div className="w-full sm:max-w-sm">
        <PlayerSearchSelect
          players={sortedPlayers}
          value={selectedPlayerId}
          onChange={handlePlayerChange}
          ariaLabel="Player"
          allowEmptyOption
          emptyOptionLabel="Pick a player"
        />
      </div>
      {insights ? (
        <>
          <InsightsSummary
            insights={insights}
            ratingTier={getRatingTier(insights.currentRating, mmrConfig)}
            totalsVisible={MATCH_TOTALS_VISIBLE}
          />
          <EloHistoryPanel
            history={insights.eloHistory ?? []}
            isMounted={isMounted}
          />
          <ActivityPanels insights={insights} isMounted={isMounted} />
          {HEAD_TO_HEAD_ENABLED ? (
            <HeadToHeadLedger
              key={insights.player.id}
              playerId={insights.player.id}
              entries={insights.headToHead ?? []}
              initialSort={resolveSort(initialHeadToHeadSort)}
              totalsVisible={MATCH_TOTALS_VISIBLE}
              isLoading={isLoadingMatchups}
            />
          ) : null}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Pick a player to view their stats.</p>
      )}
    </div>
  );
}
