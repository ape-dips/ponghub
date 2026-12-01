"use client";

import { useMemo } from "react";
import { useIsMounted } from "@/lib/useIsMounted";
import {
  CartesianGrid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import type { HeadToHeadStats, Match, Player } from "@/lib/types";
import type { EloTimelinePoint } from "@/lib/playerStats";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import ChartLegendItem from "@/components/compare/ChartLegendItem";
import { panelStyle, sectionHeadingStyle } from "@/lib/theme";
import { cn } from "@/lib/utils";

type Props = {
  playerA: Player;
  playerB: Player;
  h2hStats: HeadToHeadStats;
  eloHistoryA: EloTimelinePoint[];
  eloHistoryB: EloTimelinePoint[];
  filteredMatches: Match[];
};

const CHART_CONFIG: ChartConfig = {
  ratingA: { label: "Player A", color: "var(--chart-1)" },
  ratingB: { label: "Player B", color: "var(--chart-2)" },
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
}: Props) {
  const isMounted = useIsMounted();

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
    <div className="flex flex-col gap-8 md:gap-6">
      <section aria-label="Head-to-head score" className={cn(panelStyle, "flex flex-col items-center gap-2")}>
        {/* Stacked on phones so long names get the full width; across from sm. */}
        <div className="grid w-full grid-cols-1 items-center gap-1 text-center sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-6">
          <span className="break-words font-display text-2xl leading-tight text-foreground sm:text-right sm:text-4xl">
            {playerA.name}
          </span>
          <span className="font-stats text-4xl text-highlight sm:text-5xl">
            {winsA}–{winsB}
          </span>
          <span className="break-words font-display text-2xl leading-tight text-foreground sm:text-left sm:text-4xl">
            {playerB.name}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          {total === 0
            ? "No matches recorded yet."
            : `${total} match${total === 1 ? "" : "es"} played`}
        </p>
      </section>

      <section aria-labelledby="matchup-elo" className={cn(panelStyle, "flex min-w-0 flex-col gap-3")}>
        <h2 id="matchup-elo" className={sectionHeadingStyle}>ELO over time</h2>
        <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <ChartLegendItem swatch="bg-chart-1" name={playerA.name} />
          <ChartLegendItem swatch="bg-chart-2" name={playerB.name} />
        </div>
        {!isMounted ? (
          <div className="h-48 w-full sm:h-56" aria-hidden="true" />
        ) : hasChart ? (
          <ChartContainer
            config={CHART_CONFIG}
            className="aspect-auto h-48 w-full sm:h-56"
          >
            <LineChart
              accessibilityLayer
              data={chartData}
              margin={{ left: 0, right: 8, bottom: 4, top: 8 }}
            >
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={40}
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
          <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
            Not enough data to chart rating movement.
          </div>
        )}
      </section>

      <section aria-labelledby="matchup-history" className={cn(panelStyle, "flex flex-col gap-1")}>
        <h2 id="matchup-history" className={sectionHeadingStyle}>Match history</h2>
        {sortedMatches.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            No matches recorded between these players yet.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {sortedMatches.map((match) => {
              const [idOne] = match.playerIds;
              const isAOne = idOne === playerA.id;
              const nameOne = isAOne ? playerA.name : playerB.name;
              const nameTwo = isAOne ? playerB.name : playerA.name;
              const winnerIsOne = match.winnerId === idOne;
              const winnerScore = winnerIsOne ? match.scores[0] : match.scores[1];
              const loserScore = winnerIsOne ? match.scores[1] : match.scores[0];
              return (
                <li key={match.id} className="flex min-h-14 items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="break-words text-base">
                      <span className="font-semibold text-foreground">{winnerIsOne ? nameOne : nameTwo}</span>
                      <span className="mx-2 font-stats text-foreground">
                        {winnerScore}–{loserScore}
                      </span>
                      <span className="text-muted-foreground">{winnerIsOne ? nameTwo : nameOne}</span>
                    </p>
                  </div>
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {dateFormatter.format(new Date(match.recordedAt))}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
