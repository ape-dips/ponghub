"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import type { HeadToHeadStats, Match, MmrConfig, Player } from "@/lib/types";
import type { EloTimelinePoint } from "@/lib/playerStats";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

type Props = {
  playerA: Player;
  playerB: Player;
  h2hStats: HeadToHeadStats;
  eloHistoryA: EloTimelinePoint[];
  eloHistoryB: EloTimelinePoint[];
  filteredMatches: Match[];
  mmrConfig?: MmrConfig;
};

const CHART_CONFIG: ChartConfig = {
  ratingA: { label: "Player A", color: "var(--primary)" },
  ratingB: { label: "Player B", color: "var(--accent)" },
} satisfies ChartConfig;

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

type ChartPoint = {
  playedAt: string;
  ratingA: number | null;
  ratingB: number | null;
};

function buildOverlayChartData(
  histA: EloTimelinePoint[],
  histB: EloTimelinePoint[],
): ChartPoint[] {
  if (histA.length === 0 && histB.length === 0) return [];

  // Collect all timestamps in chronological order
  const allTimestamps = [
    ...histA.map((p) => p.playedAt),
    ...histB.map((p) => p.playedAt),
  ].sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
  const uniqueTimestamps = [...new Set(allTimestamps)];

  let lastA: number | null = histA.length > 0 ? histA[0].rating : null;
  let lastB: number | null = histB.length > 0 ? histB[0].rating : null;

  const indexA = new Map(histA.map((p) => [p.playedAt, p.rating]));
  const indexB = new Map(histB.map((p) => [p.playedAt, p.rating]));

  return uniqueTimestamps.map((ts) => {
    if (indexA.has(ts)) lastA = indexA.get(ts)!;
    if (indexB.has(ts)) lastB = indexB.get(ts)!;
    return { playedAt: ts, ratingA: lastA, ratingB: lastB };
  });
}

export default function MatchupClient({
  playerA,
  playerB,
  h2hStats,
  eloHistoryA,
  eloHistoryB,
  filteredMatches,
  mmrConfig: _mmrConfig,
}: Props) {
  const isMounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const winsA = h2hStats.playerOneWins ?? 0;
  const winsB = h2hStats.playerTwoWins ?? 0;
  const total = h2hStats.totalMatches ?? 0;

  const sortedMatches = useMemo(
    () => [...filteredMatches].sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()),
    [filteredMatches],
  );

  const chartData = useMemo(
    () => buildOverlayChartData(eloHistoryA, eloHistoryB),
    [eloHistoryA, eloHistoryB],
  );

  const [eloMin, eloMax] = useMemo(() => {
    if (chartData.length === 0) return [0, 600] as const;
    const ratings = chartData.flatMap((p) => [p.ratingA, p.ratingB]).filter((v): v is number => v !== null);
    const min = Math.min(...ratings);
    const max = Math.max(...ratings);
    const pad = 20;
    return [Math.floor((min - pad) / 50) * 50, Math.ceil((max + pad) / 50) * 50] as const;
  }, [chartData]);

  const hasChart = chartData.length > 1;

  return (
    <div className="space-y-8">
      {/* H2H badge */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm text-center">
        <h1 className="text-lg font-semibold text-muted-foreground uppercase tracking-widest mb-3">
          Head-to-Head
        </h1>
        <div className="flex items-center justify-center gap-4 flex-wrap">
          <span className="text-3xl font-display text-foreground">{playerA.name}</span>
          <span className="text-4xl font-display tabular-nums text-primary">
            {winsA}–{winsB}
          </span>
          <span className="text-3xl font-display text-foreground">{playerB.name}</span>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          {total === 0
            ? "No matches recorded yet."
            : `${total} match${total === 1 ? "" : "es"} played`}
        </p>
      </div>

      {/* ELO overlay chart */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <h2 className="text-base font-semibold text-foreground mb-4">ELO rating over time</h2>
        <div className="flex items-center gap-4 mb-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-6 bg-primary rounded" />
            {playerA.name}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-6 bg-accent rounded" />
            {playerB.name}
          </span>
        </div>
        {!isMounted ? (
          <div className="h-48 w-full rounded-2xl border border-border bg-muted/30" aria-hidden="true" />
        ) : hasChart ? (
          <ChartContainer
            config={CHART_CONFIG}
            className="aspect-auto h-48 w-full rounded-2xl border border-border bg-muted/30 p-4 sm:h-56"
          >
            <LineChart
              accessibilityLayer
              data={chartData}
              margin={{ left: 40, right: 16, bottom: 8, top: 16 }}
            >
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={48}
                tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                domain={[eloMin, eloMax]}
                tickFormatter={(v: number) => String(Math.round(v))}
              />
              <XAxis dataKey="playedAt" hide />
              <ChartTooltip
                cursor={{ strokeDasharray: "4 4" }}
                content={
                  <ChartTooltipContent
                    hideIndicator
                    formatter={(_value, _name, item) => {
                      const d = item?.payload as ChartPoint | undefined;
                      if (!d) return null;
                      return (
                        <div className="space-y-1">
                          <p className="text-xs text-muted-foreground">
                            {dateTimeFormatter.format(new Date(d.playedAt))}
                          </p>
                          <p className="font-semibold text-foreground">
                            {playerA.name}: {Math.round(d.ratingA ?? 0)}
                          </p>
                          <p className="font-semibold text-foreground">
                            {playerB.name}: {Math.round(d.ratingB ?? 0)}
                          </p>
                        </div>
                      );
                    }}
                  />
                }
              />
              <Line
                dataKey="ratingA"
                type="monotone"
                stroke="var(--color-ratingA)"
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
                connectNulls
              />
              <Line
                dataKey="ratingB"
                type="monotone"
                stroke="var(--color-ratingB)"
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
                connectNulls
              />
            </LineChart>
          </ChartContainer>
        ) : (
          <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-border bg-muted/30 text-sm text-muted-foreground">
            Not enough data to chart rating movement.
          </div>
        )}
      </div>

      {/* Match list */}
      <div className="rounded-2xl border border-border bg-card shadow-sm">
        <div className="px-6 py-4 border-b border-border">
          <h2 className="text-base font-semibold text-foreground">Match history</h2>
        </div>
        {sortedMatches.length === 0 ? (
          <p className="px-6 py-8 text-sm text-muted-foreground">
            No matches recorded between these players yet.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {sortedMatches.map((match) => {
              const [idOne, idTwo] = match.playerIds;
              const isAOne = idOne === playerA.id;
              const nameOne = isAOne ? playerA.name : playerB.name;
              const nameTwo = isAOne ? playerB.name : playerA.name;
              const scoreOne = match.scores[0];
              const scoreTwo = match.scores[1];
              const winnerName = match.winnerId === idOne ? nameOne : nameTwo;
              return (
                <li
                  key={match.id}
                  className="flex flex-col gap-1 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-foreground">{winnerName}</span>
                    <span className="font-stats text-foreground tabular-nums">
                      {scoreOne}–{scoreTwo}
                    </span>
                    <span className="text-muted-foreground">
                      {winnerName === nameOne ? nameTwo : nameOne}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {dateFormatter.format(new Date(match.recordedAt))}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
