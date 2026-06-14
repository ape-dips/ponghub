"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import PlayerSearchSelect from "@/components/PlayerSearchSelect";
import type { HeadToHeadStats, Match, MmrConfig, Player } from "@/lib/types";
import { computePlayerInsights } from "@/lib/playerStats";
import { getRatingTier } from "@/lib/ratingTiers";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { cn } from "@/lib/utils";

const percentageFormatter = new Intl.NumberFormat("en-US", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const numberFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

type PlayerCompareClientProps = {
  players: Player[];
  matches: Match[];
  mmrConfig?: MmrConfig;
  initialPlayerAId?: number;
  initialPlayerBId?: number;
  headToHead: HeadToHeadStats;
};

const COMPARE_CHART_CONFIG: ChartConfig = {
  playerA: { label: "Player A", color: "var(--primary)" },
  playerB: { label: "Player B", color: "var(--accent)" },
} satisfies ChartConfig;

function StatCard({
  label,
  value,
  helper,
}: {
  label: string;
  value: React.ReactNode;
  helper?: string;
}) {
  return (
    <div className="rounded-xl bg-muted/40 px-4 py-3">
      <p className="font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 font-stats text-lg font-semibold text-foreground">{value}</p>
      {helper && <p className="mt-0.5 text-xs text-muted-foreground">{helper}</p>}
    </div>
  );
}

export default function PlayerCompareClient({
  players,
  matches,
  mmrConfig,
  initialPlayerAId,
  initialPlayerBId,
  headToHead,
}: PlayerCompareClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const isMounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const playerAId = initialPlayerAId;
  const playerBId = initialPlayerBId;

  const insightsA = useMemo(
    () => (playerAId != null ? computePlayerInsights(playerAId, players, matches, undefined, mmrConfig) : null),
    [playerAId, players, matches, mmrConfig],
  );

  const insightsB = useMemo(
    () => (playerBId != null ? computePlayerInsights(playerBId, players, matches, undefined, mmrConfig) : null),
    [playerBId, players, matches, mmrConfig],
  );

  const chartData = useMemo(() => {
    const historyA = insightsA?.eloHistory ?? [];
    const historyB = insightsB?.eloHistory ?? [];
    const maxLen = Math.max(historyA.length, historyB.length);
    return Array.from({ length: maxLen }, (_, i) => ({
      index: i,
      playerA: historyA[i] != null ? Math.round(historyA[i].rating) : null,
      playerB: historyB[i] != null ? Math.round(historyB[i].rating) : null,
    }));
  }, [insightsA, insightsB]);

  const [yMin, yMax] = useMemo(() => {
    const values = chartData.flatMap((d) => [d.playerA, d.playerB]).filter((v): v is number => v != null);
    if (values.length === 0) return [300, 600];
    const min = Math.min(...values);
    const max = Math.max(...values);
    return [Math.floor((min - 20) / 50) * 50, Math.ceil((max + 20) / 50) * 50];
  }, [chartData]);

  const handlePlayerAChange = (value: number | "") => {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (typeof value === "number") {
      params.set("a", String(value));
    } else {
      params.delete("a");
    }
    router.push(`/players/compare?${params.toString()}`, { scroll: false });
  };

  const handlePlayerBChange = (value: number | "") => {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (typeof value === "number") {
      params.set("b", String(value));
    } else {
      params.delete("b");
    }
    router.push(`/players/compare?${params.toString()}`, { scroll: false });
  };

  const tierA = insightsA ? getRatingTier(insightsA.currentRating, mmrConfig) : null;
  const tierB = insightsB ? getRatingTier(insightsB.currentRating, mmrConfig) : null;

  const playerAName = insightsA?.player.name ?? "Player A";
  const playerBName = insightsB?.player.name ?? "Player B";

  const chartConfigWithNames: ChartConfig = {
    playerA: { label: playerAName, color: "var(--primary)" },
    playerB: { label: playerBName, color: "var(--accent)" },
  };

  // H2H badge
  const h2hA = headToHead.playerOneWins ?? 0;
  const h2hB = headToHead.playerTwoWins ?? 0;
  const h2hTotal = headToHead.totalMatches ?? 0;

  return (
    <div className="space-y-6">
      {/* Player selectors */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="mb-1 block font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Player A
          </label>
          <PlayerSearchSelect
            players={players}
            value={playerAId ?? ""}
            onChange={handlePlayerAChange}
            placeholder="Select Player A"
            allowEmptyOption
            emptyOptionLabel="Select player"
          />
        </div>
        <div className="flex flex-col items-center justify-end pb-1">
          {h2hTotal > 0 ? (
            <div
              className="rounded-2xl border border-border bg-muted/40 px-4 py-2 text-center"
              aria-label={`Head to head record: ${h2hA}–${h2hB}`}
            >
              <p className="font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                H2H
              </p>
              <p className="font-stats text-2xl font-semibold text-foreground">
                {h2hA}–{h2hB}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-muted/40 px-4 py-2 text-center">
              <p className="font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                H2H
              </p>
              <p className="font-stats text-sm text-muted-foreground">—</p>
            </div>
          )}
        </div>
        <div className="flex-1">
          <label className="mb-1 block font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Player B
          </label>
          <PlayerSearchSelect
            players={players}
            value={playerBId ?? ""}
            onChange={handlePlayerBChange}
            placeholder="Select Player B"
            allowEmptyOption
            emptyOptionLabel="Select player"
          />
        </div>
      </div>

      {/* Side-by-side stats */}
      {(insightsA || insightsB) && (
        <div className="flex flex-col gap-4 sm:flex-row">
          {/* Player A stats */}
          <div className="flex-1 space-y-2">
            {insightsA ? (
              <>
                <p className="font-semibold text-foreground">{playerAName}</p>
                <StatCard
                  label="ELO"
                  value={
                    <span className="inline-flex items-center gap-2">
                      {numberFormatter.format(insightsA.currentRating)}
                      {tierA && (
                        <span
                          className={cn("h-2.5 w-2.5 rounded-full", tierA.dotClassName)}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  }
                  helper={tierA?.label}
                />
                <StatCard
                  label="Win rate"
                  value={percentageFormatter.format(insightsA.winRate)}
                  helper={`${insightsA.wins}W – ${insightsA.losses}L`}
                />
                <StatCard
                  label="Streak"
                  value={
                    insightsA.longestWinStreak.count > 0
                      ? `${insightsA.longestWinStreak.count}W`
                      : "—"
                  }
                  helper="Longest win streak"
                />
              </>
            ) : (
              <div className="flex h-32 items-center justify-center rounded-xl bg-muted/20 text-sm text-muted-foreground">
                Select Player A
              </div>
            )}
          </div>

          {/* Player B stats */}
          <div className="flex-1 space-y-2">
            {insightsB ? (
              <>
                <p className="font-semibold text-foreground">{playerBName}</p>
                <StatCard
                  label="ELO"
                  value={
                    <span className="inline-flex items-center gap-2">
                      {numberFormatter.format(insightsB.currentRating)}
                      {tierB && (
                        <span
                          className={cn("h-2.5 w-2.5 rounded-full", tierB.dotClassName)}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  }
                  helper={tierB?.label}
                />
                <StatCard
                  label="Win rate"
                  value={percentageFormatter.format(insightsB.winRate)}
                  helper={`${insightsB.wins}W – ${insightsB.losses}L`}
                />
                <StatCard
                  label="Streak"
                  value={
                    insightsB.longestWinStreak.count > 0
                      ? `${insightsB.longestWinStreak.count}W`
                      : "—"
                  }
                  helper="Longest win streak"
                />
              </>
            ) : (
              <div className="flex h-32 items-center justify-center rounded-xl bg-muted/20 text-sm text-muted-foreground">
                Select Player B
              </div>
            )}
          </div>
        </div>
      )}

      {/* ELO history overlay chart */}
      {chartData.length > 1 && (
        <div className="rounded-2xl border border-border bg-card p-4">
          <h3 className="mb-4 text-base font-semibold text-foreground">ELO History</h3>
          {!isMounted ? (
            <div className="h-56 w-full rounded-xl bg-muted/30" aria-hidden="true" />
          ) : (
            <ChartContainer
              config={chartConfigWithNames}
              className="aspect-auto h-56 w-full rounded-xl bg-muted/30 p-2"
            >
              <LineChart data={chartData} margin={{ left: 40, right: 16, bottom: 8, top: 8 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  domain={[yMin, yMax]}
                  tickFormatter={(v: number) => numberFormatter.format(v)}
                />
                <XAxis dataKey="index" hide />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="playerA"
                  name={playerAName}
                  stroke="var(--primary)"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="playerB"
                  name={playerBName}
                  stroke="var(--accent)"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
              </LineChart>
            </ChartContainer>
          )}
        </div>
      )}

      {(!playerAId && !playerBId) && (
        <div className="rounded-2xl border border-border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">
            Select two players above to compare their stats and ELO history.
          </p>
        </div>
      )}
    </div>
  );
}
