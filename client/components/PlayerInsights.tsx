"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import PlayerSearchSelect from "@/components/PlayerSearchSelect";
import type { Match, MmrConfig, Player } from "@/lib/types";
import {
  computePlayerInsights,
  type HeadToHeadEntry,
} from "@/lib/playerStats";
import { getRatingTier } from "@/lib/ratingTiers";
import { isFeatureEnabled } from "@/lib/featureToggles";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ButtonGroup,
} from "@/components/ui/button-group";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import InsightStat from "@/components/player-insights/InsightStat";
import { usePlayerMatchups } from "@/components/player-insights/usePlayerMatchups";
import {
  chartDateFormatter,
  chartDateTimeFormatter,
  describeStreak,
  eloDeltaFormatter,
  ELO_CHART_MATCH_LIMIT,
  formatHour,
  formatWeekday,
  listFormatter,
  numberFormatter,
  percentageFormatter,
  WEEKDAY_DISPLAY_ORDER,
} from "@/components/player-insights/formatters";
import {
  buildEloChartData,
  filterEloHistory,
  type EloHistoryLimit,
  type EloHistoryRange,
} from "@/components/player-insights/eloHistory";

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

const ELO_CHART_CONFIG: ChartConfig = {
  rating: { label: "ELO rating", color: "var(--primary)" },
} satisfies ChartConfig;

const WEEKDAY_CHART_CONFIG: ChartConfig = {
  day: { label: "Matches logged", color: "var(--primary)" },
} satisfies ChartConfig;

const HOURLY_CHART_CONFIG: ChartConfig = {
  count: { label: "Matches logged", color: "var(--primary)" },
} satisfies ChartConfig;

type HeadToHeadSortKey = "games" | "wins" | "losses" | "winRate";
type HeadToHeadRow = HeadToHeadEntry & { winRate: number };

type PlayerInsightsProps = {
  players: Player[];
  matches: Match[];
  mmrConfig?: MmrConfig;
  initialPlayerId?: number;
  initialHeadToHeadSort?: HeadToHeadSortKey;
};


type DayActivityBucket = {
  day: number;
  label: string;
  shortLabel: string;
  count: number;
};

type HourActivityBucket = {
  hour: number;
  label: string;
  count: number;
};

type EloChartDatum = {
  xValue: number;
  label: string;
  rating: number;
  ratingDelta: number;
  opponentName: string | null;
  result: "initial" | "win" | "loss";
  playedAt: string | null;
  score: [number, number] | null;
};

const HEAD_TO_HEAD_ENABLED = isFeatureEnabled("headToHeadTab");
const MATCH_TOTALS_VISIBLE = isFeatureEnabled("leaderboardMatchTotals");
const HEAD_TO_HEAD_TOTALS_VISIBLE = MATCH_TOTALS_VISIBLE;
const ELO_HISTORY_LIMIT_OPTIONS: readonly EloHistoryLimit[] = [10, 20, 50, "all"];
const ELO_HISTORY_RANGE_OPTIONS: readonly EloHistoryRange[] = ["day", "week", "month", "all"];

export default function PlayerInsights({
  players,
  matches,
  mmrConfig,
  initialPlayerId,
  initialHeadToHeadSort,
}: PlayerInsightsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const sortedPlayers = useMemo(
    () => players.toSorted((a, b) => collator.compare(a.name, b.name)),
    [players],
  );

  const fallbackPlayerId = sortedPlayers[0]?.id ?? "";

  const isMounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const [eloHistoryLimit, setEloHistoryLimit] = useState<EloHistoryLimit>(ELO_CHART_MATCH_LIMIT);
  const [eloHistoryRange, setEloHistoryRange] = useState<EloHistoryRange>("all");

  const [selectedPlayerId, setSelectedPlayerId] = useState<number | "">(() => {
    if (
      typeof initialPlayerId === "number" &&
      sortedPlayers.some((player) => player.id === initialPlayerId)
    ) {
      return initialPlayerId;
    }
    return fallbackPlayerId;
  });

  useEffect(() => {
    if (typeof initialPlayerId !== "number") {
      return;
    }

    if (!sortedPlayers.some((player) => player.id === initialPlayerId)) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setSelectedPlayerId((previous) =>
        previous === initialPlayerId ? previous : initialPlayerId,
      );
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [initialPlayerId, sortedPlayers]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setSelectedPlayerId((previous) => {
        if (previous === "") {
          return fallbackPlayerId;
        }

        if (typeof previous === "number") {
          const stillExists = sortedPlayers.some((player) => player.id === previous);
          if (stillExists) {
            return previous;
          }
        }

        return fallbackPlayerId;
      });
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [sortedPlayers, fallbackPlayerId]);

  const handlePlayerChange = (value: number | "") => {
    setSelectedPlayerId(value);

    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (typeof value === "number") {
      params.set("player", String(value));
    } else {
      params.delete("player");
    }

    const queryString = params.toString();
    const nextUrl = queryString ? `${pathname}?${queryString}` : pathname;
    router.replace(nextUrl, { scroll: false });
  };

  const { selectedMatchups, isLoadingMatchups } = usePlayerMatchups(selectedPlayerId, matches);

  const insights = useMemo(() => {
    if (typeof selectedPlayerId !== "number") {
      return null;
    }
    return computePlayerInsights(selectedPlayerId, players, matches, selectedMatchups, mmrConfig);
  }, [selectedPlayerId, players, matches, selectedMatchups, mmrConfig]);

  let normalizedInitialHeadToHeadSort: HeadToHeadSortKey;
  if (initialHeadToHeadSort === "wins" || initialHeadToHeadSort === "losses" || initialHeadToHeadSort === "games") {
    normalizedInitialHeadToHeadSort = initialHeadToHeadSort;
  } else if (initialHeadToHeadSort === "winRate") {
    normalizedInitialHeadToHeadSort = "winRate";
  } else {
    normalizedInitialHeadToHeadSort = HEAD_TO_HEAD_TOTALS_VISIBLE ? "games" : "winRate";
  }

  if (!HEAD_TO_HEAD_TOTALS_VISIBLE && normalizedInitialHeadToHeadSort !== "winRate") {
    normalizedInitialHeadToHeadSort = "winRate";
  }

  const [headToHeadSort, setHeadToHeadSort] = useState<HeadToHeadSortKey>(normalizedInitialHeadToHeadSort);
  const [headToHeadSortDirection, setHeadToHeadSortDirection] = useState<"asc" | "desc">("desc");

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setHeadToHeadSort(normalizedInitialHeadToHeadSort);
      setHeadToHeadSortDirection("desc");
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [selectedPlayerId, normalizedInitialHeadToHeadSort]);

  const headToHeadRows: HeadToHeadRow[] = useMemo(() => {
    if (!insights) {
      return [];
    }

    const rows = insights.headToHead ?? [];
    const enriched: HeadToHeadRow[] = rows.map((row) => ({
      ...row,
      winRate: row.total > 0 ? row.wins / row.total : 0,
    }));

    const valueForKey = (row: HeadToHeadRow, key: HeadToHeadSortKey) => {
      switch (key) {
        case "wins":
          return row.wins;
        case "losses":
          return row.losses;
        case "winRate":
          return row.winRate;
        case "games":
        default:
          return row.total;
      }
    };

    return enriched
      .filter((row) => row.total > 0)
      .sort((a, b) => {
        const valueA = valueForKey(a, headToHeadSort);
        const valueB = valueForKey(b, headToHeadSort);

        if (valueA !== valueB) {
          return headToHeadSortDirection === "desc" ? valueB - valueA : valueA - valueB;
        }

        if (b.total !== a.total) {
          return b.total - a.total;
        }

        if (b.wins !== a.wins) {
          return b.wins - a.wins;
        }

        if (b.losses !== a.losses) {
          return b.losses - a.losses;
        }

        return collator.compare(a.opponentName, b.opponentName);
      });
  }, [insights, headToHeadSort, headToHeadSortDirection]);

  const updateHeadToHeadSort = (key: HeadToHeadSortKey) => {
    if (!HEAD_TO_HEAD_TOTALS_VISIBLE && key !== "winRate") {
      key = "winRate";
    }
    if (headToHeadSort === key) {
      setHeadToHeadSortDirection((direction) => (direction === "desc" ? "asc" : "desc"));
    } else {
      setHeadToHeadSort(key);
      setHeadToHeadSortDirection("desc");
    }
  };

  const sortIndicator = (key: HeadToHeadSortKey) => {
    if (headToHeadSort !== key) {
      return "↕";
    }
    return headToHeadSortDirection === "desc" ? "↓" : "↑";
  };

  const fullEloHistory = useMemo(() => insights?.eloHistory ?? [], [insights]);

  const limitedEloHistory = useMemo(
    () => filterEloHistory(fullEloHistory, eloHistoryRange, eloHistoryLimit),
    [eloHistoryLimit, eloHistoryRange, fullEloHistory],
  );

  const eloChartData = useMemo(
    () =>
      buildEloChartData(limitedEloHistory, (playedAt, result) => {
        if (result === "initial" || !playedAt) {
          return "Start";
        }
        return chartDateFormatter.format(new Date(playedAt));
      }) as EloChartDatum[],
    [limitedEloHistory],
  );

  const chartMatchesCount = Math.max(
    Math.min(
      eloChartData.length - 1,
      eloHistoryLimit === "all" ? Number.POSITIVE_INFINITY : eloHistoryLimit,
    ),
    0,
  );
  const hasTimeline = eloChartData.length > 1;
  const chartDelta = hasTimeline ? eloChartData[eloChartData.length - 1].rating - eloChartData[0].rating : 0;
  const TrendIcon = chartDelta >= 0 ? TrendingUp : TrendingDown;

  const eloChartConfig = ELO_CHART_CONFIG;

  const [eloMinDomain, eloMaxDomain] = useMemo(() => {
    if (eloChartData.length === 0) {
      return [0, 0] as const;
    }
    const values = eloChartData.map((point) => point.rating);
    const minValue = Math.min(...values);
    const maxValue = Math.max(...values);
    const padding = 10;
    const paddedMin = Math.floor((minValue - padding) / 100) * 100;
    const paddedMax = Math.ceil((maxValue + padding) / 100) * 100;
    return [paddedMin, paddedMax] as const;
  }, [eloChartData]);

  const summaryGridClass = MATCH_TOTALS_VISIBLE ? "grid gap-6 md:grid-cols-4" : "grid gap-6 md:grid-cols-3";

  const dayOfWeekActivity = useMemo(() => {
    if (!insights) {
      return {
        ordered: [] as DayActivityBucket[],
        maxCount: 0,
        peakLabels: [] as string[],
      };
    }

    const dayCounts = (insights.dayOfWeekCounts ?? []).filter((item) => item.day >= 1 && item.day <= 5);
    const ordered = WEEKDAY_DISPLAY_ORDER.filter((day) => day >= 1 && day <= 5).map((day) => {
      const entry = dayCounts.find((item) => item.day === day);
      const count = entry?.count ?? 0;
      return {
        day,
        label: formatWeekday(day, "long"),
        shortLabel: formatWeekday(day, "short"),
        count,
      } satisfies DayActivityBucket;
    });

    const maxCount = Math.max(...ordered.map((item) => item.count), 0);
    const peakLabels = ordered
      .filter((item) => item.count === maxCount && maxCount > 0)
      .map((item) => item.label);

    return { ordered, maxCount, peakLabels };
  }, [insights]);

  const weekdayChartConfig = WEEKDAY_CHART_CONFIG;

  const hourlyChartConfig = HOURLY_CHART_CONFIG;

  const hourlyActivity = useMemo(() => {
    if (!insights) {
      return {
        buckets: [] as HourActivityBucket[],
        ordered: [] as HourActivityBucket[],
        daytime: [] as HourActivityBucket[],
        maxCount: 0,
        peakLabels: [] as string[],
        peakBuckets: [] as HourActivityBucket[],
      };
    }

    const hourlyDistribution = insights.hourlyDistribution ?? [];
    const buckets = Array.from({ length: 24 }, (_, hour) => {
      const entry = hourlyDistribution.find((bucket) => bucket.hour === hour);
      const count = entry?.count ?? 0;
      return {
        hour,
        label: formatHour(hour),
        count,
      } satisfies HourActivityBucket;
    });

    const maxCount = Math.max(...buckets.map((bucket) => bucket.count), 0);
    const peakBuckets = buckets.filter((bucket) => bucket.count === maxCount && maxCount > 0);
    const peakLabels = peakBuckets.map((bucket) => bucket.label);
    const rotatedHours = Array.from({ length: 24 }, (_, index) => (12 + index) % 24);
    const ordered = rotatedHours.map((hour) => buckets[hour]);
    const daytime = Array.from({ length: 13 }, (_, index) => 6 + index)
      .filter((hour) => hour <= 18)
      .map((hour) => buckets[hour]);

    return { buckets, ordered, daytime, maxCount, peakLabels, peakBuckets };
  }, [insights]);

  const longestWinStreak = insights?.longestWinStreak ?? {
    count: 0,
    start: null,
    end: null,
  };
  const ratingTier = insights ? getRatingTier(insights.currentRating, mmrConfig) : null;

  if (players.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Add a player first to unlock the stats dashboard.
      </p>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-foreground">Player stats</h2>
            <p className="text-sm text-muted-foreground">
              Choose a player to explore ELO trends, head-to-head highlights, and win rates.
            </p>
          </div>
          <div className="w-full max-w-xs">
            <PlayerSearchSelect
              players={sortedPlayers}
              value={selectedPlayerId}
              onChange={handlePlayerChange}
              placeholder="Search player"
              allowEmptyOption
              emptyOptionLabel="Pick a player"
            />
          </div>
        </div>
        {insights ? (
          <>
            <div className={summaryGridClass}>
              <InsightStat
                label="Current ELO"
                value={
                  <span className="inline-flex items-center gap-2">
                    {numberFormatter.format(insights.currentRating)}
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 rounded-full ${ratingTier?.dotClassName ?? "bg-slate-400"}`}
                    />
                  </span>
                }
                helper={
                  ratingTier
                    ? `${ratingTier.label} tier • Best ${numberFormatter.format(insights.bestRating)} • Worst ${numberFormatter.format(insights.worstRating)}`
                    : `Best ${numberFormatter.format(insights.bestRating)} • Worst ${numberFormatter.format(insights.worstRating)}`
                }
              />
              <InsightStat
                label="Win rate"
                value={percentageFormatter.format(insights.winRate)}
                helper={
                  insights.recentPerformance.matches > 0
                    ? `Last 7d: ${insights.recentPerformance.wins}-${insights.recentPerformance.losses}`
                    : "No matches in past 7 days."
                }
              />
              {MATCH_TOTALS_VISIBLE ? (
                <InsightStat
                  label="Match record"
                  value={`${numberFormatter.format(insights.wins)}-${numberFormatter.format(insights.losses)}`}
                  helper={`Across ${numberFormatter.format(insights.uniqueOpponents)} ${insights.uniqueOpponents === 1 ? "opponent" : "opponents"} • ${numberFormatter.format(insights.totalMatches)} matches`}
                />
              ) : null}
              <InsightStat
                label="Longest streak"
                value={
                  longestWinStreak.count > 0
                    ? numberFormatter.format(longestWinStreak.count)
                    : "—"
                }
                helper={describeStreak(longestWinStreak.count, longestWinStreak.start, longestWinStreak.end)}
              />
            </div>
            {(insights.dominators?.length > 0 || insights.victims?.length > 0) && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {insights.dominators?.[0] && (
                  <div className="rounded-2xl border border-border bg-muted/30 p-4">
                    <p className="mb-1 font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                      😈 Nemesis
                    </p>
                    <p className="text-base font-semibold text-foreground">
                      {insights.dominators[0].opponentName}
                    </p>
                    <p className="mt-0.5 font-stats text-sm text-rose-500">
                      {insights.dominators[0].losses}–{insights.dominators[0].wins} record against you
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      You&apos;ve yet to find an answer
                    </p>
                  </div>
                )}
                {insights.victims?.[0] && (
                  <div className="rounded-2xl border border-border bg-muted/30 p-4">
                    <p className="mb-1 font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                      🎯 Favourite Victim
                    </p>
                    <p className="text-base font-semibold text-foreground">
                      {insights.victims[0].opponentName}
                    </p>
                    <p className="mt-0.5 font-stats text-sm text-emerald-500">
                      {insights.victims[0].wins}–{insights.victims[0].losses} record
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Yet to beat you
                    </p>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Pick a player to view tailored stats.
          </p>
        )}
      </div>

      {insights ? (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr),minmax(0,1fr)] insights-layout-grid">
            <Card className="rounded-2xl border border-border bg-card shadow-sm lg:col-span-2">
              <CardHeader className="space-y-1">
                <CardTitle className="text-lg">Historic ELO rating</CardTitle>
                <CardDescription>
                  {chartMatchesCount > 0 ? (
                    <span className="inline-flex items-center gap-2">
                      <TrendIcon className="h-4 w-4" aria-hidden="true" />
                      {eloDeltaFormatter.format(Math.round(chartDelta))} across the viewed span
                    </span>
                  ) : (
                    `Log a match to start plotting ${insights.player.name}'s rating.`
                  )}
                </CardDescription>
                <ButtonGroup className="mt-2">
                  {ELO_HISTORY_LIMIT_OPTIONS.map((option, index) => {
                    const isActive = option === eloHistoryLimit;
                    const label = option === "all" ? "All" : String(option);
                    const isFirst = index === 0;
                    const isLast = index === ELO_HISTORY_LIMIT_OPTIONS.length - 1;
                    return (
                      <Button
                        key={option}
                        type="button"
                        size="sm"
                        variant={isActive ? "default" : "secondary"}
                        aria-pressed={isActive}
                        className={`rounded-none border-0 ${isFirst ? "rounded-l-xl" : ""} ${isLast ? "rounded-r-xl" : ""}`}
                        onClick={() => setEloHistoryLimit(option)}
                      >
                        {label}
                      </Button>
                    );
                  })}
                </ButtonGroup>
                <ButtonGroup className="mt-2">
                  {ELO_HISTORY_RANGE_OPTIONS.map((option, index) => {
                    const isActive = option === eloHistoryRange;
                    const label = option === "all"
                      ? "All"
                      : option === "day"
                        ? "Day"
                        : option === "week"
                          ? "Week"
                          : "Month";
                    const isFirst = index === 0;
                    const isLast = index === ELO_HISTORY_RANGE_OPTIONS.length - 1;
                    return (
                      <Button
                        key={option}
                        type="button"
                        size="sm"
                        variant={isActive ? "default" : "secondary"}
                        aria-pressed={isActive}
                        className={`rounded-none border-0 ${isFirst ? "rounded-l-xl" : ""} ${isLast ? "rounded-r-xl" : ""}`}
                        onClick={() => setEloHistoryRange(option)}
                      >
                        {label}
                      </Button>
                    );
                  })}
                </ButtonGroup>
              </CardHeader>
              <CardContent className="pt-2">
                {hasTimeline ? (
                  !isMounted ? (
                    <div className="h-56 w-full rounded-2xl border border-border bg-muted/30" aria-hidden="true" />
                  ) : (
                  <ChartContainer
                    config={eloChartConfig}
                    className="aspect-auto h-56 w-full rounded-2xl border border-border bg-muted/30 p-4"
                  >
                    <LineChart
                      accessibilityLayer
                      data={eloChartData}
                      margin={{ left: 40, right: 16, bottom: 12, top: 16 }}
                    >
                      <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        width={48}
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                        domain={[eloMinDomain, eloMaxDomain]}
                        tickFormatter={(value: number) => numberFormatter.format(Math.round(value))}
                      />
                      <XAxis
                        dataKey="xValue"
                        type="number"
                        domain={["dataMin", "dataMax"]}
                        allowDecimals={false}
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        tick={false}
                      />
                      <ChartTooltip
                        cursor={{ strokeDasharray: "4 4" }}
                        content={
                          <ChartTooltipContent
                            hideIndicator
                            formatter={(value, _name, item) => {
                              const data = item?.payload as EloChartDatum | undefined;
                              if (!data) {
                                return null;
                              }

                              if (data.result === "initial") {
                                return (
                                  <div className="space-y-1">
                                    <p className="text-foreground font-semibold">Starting rating</p>
                                    <p className="text-muted-foreground">
                                      ELO baseline set to {Math.round(value as number)}.
                                    </p>
                                  </div>
                                );
                              }

                              const deltaLabel = eloDeltaFormatter.format(Math.round(data.ratingDelta));
                              const opponent = data.opponentName ?? "Unknown opponent";
                              const playedAtLabel = data.playedAt
                                ? chartDateTimeFormatter.format(new Date(data.playedAt))
                                : "Date unavailable";
                              const resultLabel = data.result === "win" ? "Defeated" : "Lost to";

                              return (
                                <div className="space-y-1">
                                  <p className="font-semibold text-foreground">
                                    {Math.round(value as number)} ELO ({deltaLabel})
                                  </p>
                                  <p className="text-muted-foreground">{resultLabel} {opponent}</p>
                                  {data.score ? (
                                    <p className="text-muted-foreground">
                                      Final score {data.score[0]}&ndash;{data.score[1]}
                                    </p>
                                  ) : null}
                                  <p className="text-muted-foreground">{playedAtLabel}</p>
                                </div>
                              );
                            }}
                          />
                        }
                      />
                      <Line
                        dataKey="rating"
                        type="monotone"
                        stroke="var(--color-rating)"
                        strokeWidth={2.75}
                        dot={false}
                        activeDot={{ r: 4 }}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ChartContainer>
                  )
                ) : (
                  <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-border bg-muted/30 text-sm text-muted-foreground">
                    Not enough matches yet to chart rating movement. Record a few games to unlock the trendline.
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-border bg-card shadow-sm insights-weekly-card">
              <CardHeader className="space-y-1">
                <CardTitle className="text-lg">Weekly cadence</CardTitle>
                <CardDescription>
                  {dayOfWeekActivity.maxCount > 0 && dayOfWeekActivity.peakLabels.length > 0
                    ? `Most matches land on ${dayOfWeekActivity.peakLabels.length === 1
                        ? dayOfWeekActivity.peakLabels[0]
                        : listFormatter.format(dayOfWeekActivity.peakLabels)}.`
                    : "Log weekday matches to unlock this chart."}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-2">
                {dayOfWeekActivity.maxCount > 0 ? (
                  !isMounted ? (
                    <div className="h-48 w-full rounded-2xl border border-border bg-muted/30" aria-hidden="true" />
                  ) : (
                  <ChartContainer
                    config={weekdayChartConfig}
                    className="aspect-auto h-48 w-full rounded-2xl border border-border bg-muted/30 p-4"
                  >
                    <BarChart
                      accessibilityLayer
                      data={dayOfWeekActivity.ordered}
                      margin={{ top: 12, left: 8, right: 8, bottom: 8 }}
                    >
                      <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="var(--border)" />
                      <XAxis
                        dataKey="shortLabel"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={10}
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <ChartTooltip
                        cursor={{ fill: "rgba(15, 23, 42, 0.04)" }}
                        content={
                          <ChartTooltipContent
                            hideIndicator
                            formatter={(value, _name, item) => {
                              const dayItem = item?.payload as DayActivityBucket | undefined;
                              if (!dayItem) {
                                return null;
                              }
                              return (
                                <div className="space-y-1">
                                  <p className="font-semibold text-foreground">{dayItem.label}</p>
                                  <p className="text-muted-foreground">{value as number} matches logged</p>
                                </div>
                              );
                            }}
                          />
                        }
                      />
                      <Bar dataKey="count" radius={8} fill="var(--color-day)">
                        <LabelList
                          dataKey="count"
                          position="top"
                          offset={12}
                          className="fill-foreground"
                          fontSize={12}
                        />
                      </Bar>
                    </BarChart>
                  </ChartContainer>
                  )
                ) : (
                  <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-border bg-muted/30 text-sm text-muted-foreground">
                    Add weekday matches to highlight cadence.
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-border bg-card shadow-sm insights-hourly-card">
              <CardHeader className="space-y-1">
                <CardTitle className="text-lg">Daily rhythm</CardTitle>
                <CardDescription>
                  {hourlyActivity.maxCount > 0 && hourlyActivity.peakLabels.length > 0
                    ? `Heaviest traffic lands around ${hourlyActivity.peakLabels.length === 1
                        ? hourlyActivity.peakLabels[0]
                        : listFormatter.format(hourlyActivity.peakLabels)}.`
                    : "Log matches to surface when games usually start."}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-2">
                {hourlyActivity.maxCount > 0 ? (
                  !isMounted ? (
                    <div className="h-56 w-full rounded-2xl border border-border bg-muted/30" aria-hidden="true" />
                  ) : (
                  <ChartContainer
                    config={hourlyChartConfig}
                    className="aspect-auto h-56 w-full rounded-2xl border border-border bg-muted/30 p-4"
                  >
                    <BarChart
                      accessibilityLayer
                      data={hourlyActivity.daytime}
                      margin={{ top: 12, left: 8, right: 8, bottom: 8 }}
                      barCategoryGap={0}
                    >
                      <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="var(--border)" />
                      <XAxis
                        dataKey={(bucket: HourActivityBucket) => formatHour(bucket.hour)}
                        tickLine={false}
                        axisLine={false}
                        tickMargin={10}
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <ChartTooltip
                        cursor={{ fill: "rgba(15, 23, 42, 0.04)" }}
                        content={
                          <ChartTooltipContent
                            hideIndicator
                            formatter={(value, _name, item) => {
                              const bucket = item?.payload as HourActivityBucket | undefined;
                              if (!bucket) {
                                return null;
                              }
                              return (
                                <div className="space-y-1">
                                  <p className="font-semibold text-foreground">{formatHour(bucket.hour)}</p>
                                  <p className="text-muted-foreground">{value as number} matches logged</p>
                                </div>
                              );
                            }}
                          />
                        }
                      />
                      <Bar dataKey="count" fill="var(--color-count)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ChartContainer>
                  )
                ) : (
                  <div className="flex h-64 w-full items-center justify-center rounded-2xl border border-dashed border-border bg-muted/30 text-sm text-muted-foreground">
                    Log a few matches to visualize the daily rhythm.
                  </div>
                )}
              </CardContent>
            </Card>

          </div>
          {HEAD_TO_HEAD_ENABLED ? (
            <section className="space-y-6 rounded-2xl border border-border bg-card p-6 shadow-sm insights-headtohead-card">
              <header className="space-y-1">
                <h3 className="text-lg font-semibold text-foreground">Head-to-head ledger</h3>
                <p className="text-sm text-muted-foreground">
                  Every rival {insights.player.name} has faced, sorted by how many battles they&apos;ve fought.
                </p>
              </header>
              {isLoadingMatchups ? (
                <p className="text-sm text-muted-foreground">Refreshing matchup stats…</p>
              ) : null}
              {headToHeadRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No rivalries logged yet. Record a few matches to unlock the head-to-head breakdown.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-border text-sm">
                    <thead>
                      <tr className="text-left text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                        <th className="px-3 py-2">Opponent</th>
                        {HEAD_TO_HEAD_TOTALS_VISIBLE ? (
                          <>
                            <th className="px-3 py-2">
                              <button
                                type="button"
                                onClick={() => updateHeadToHeadSort("games")}
                                className={`inline-flex items-center gap-1 font-semibold transition ${
                                  headToHeadSort === "games"
                                    ? "text-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                Games
                                <span aria-hidden="true" className="text-xs">
                                  {sortIndicator("games")}
                                </span>
                                <span className="sr-only">
                                  {headToHeadSort === "games" && headToHeadSortDirection === "desc"
                                    ? " sorted high to low"
                                    : headToHeadSort === "games" && headToHeadSortDirection === "asc"
                                      ? " sorted low to high"
                                      : " sortable"}
                                </span>
                              </button>
                            </th>
                            <th className="px-3 py-2">
                              <button
                                type="button"
                                onClick={() => updateHeadToHeadSort("wins")}
                                className={`inline-flex items-center gap-1 font-semibold transition ${
                                  headToHeadSort === "wins"
                                    ? "text-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                Wins
                                <span aria-hidden="true" className="text-xs">
                                  {sortIndicator("wins")}
                                </span>
                                <span className="sr-only">
                                  {headToHeadSort === "wins" && headToHeadSortDirection === "desc"
                                    ? " sorted high to low"
                                    : headToHeadSort === "wins" && headToHeadSortDirection === "asc"
                                      ? " sorted low to high"
                                      : " sortable"}
                                </span>
                              </button>
                            </th>
                            <th className="px-3 py-2">
                              <button
                                type="button"
                                onClick={() => updateHeadToHeadSort("losses")}
                                className={`inline-flex items-center gap-1 font-semibold transition ${
                                  headToHeadSort === "losses"
                                    ? "text-foreground"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                Losses
                                <span aria-hidden="true" className="text-xs">
                                  {sortIndicator("losses")}
                                </span>
                                <span className="sr-only">
                                  {headToHeadSort === "losses" && headToHeadSortDirection === "desc"
                                    ? " sorted high to low"
                                    : headToHeadSort === "losses" && headToHeadSortDirection === "asc"
                                      ? " sorted low to high"
                                      : " sortable"}
                                </span>
                              </button>
                            </th>
                          </>
                        ) : (
                          <th className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => updateHeadToHeadSort("winRate")}
                              className={`inline-flex items-center gap-1 font-semibold transition ${
                                headToHeadSort === "winRate"
                                  ? "text-foreground"
                                  : "text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              Win rate
                              <span aria-hidden="true" className="text-xs">
                                {sortIndicator("winRate")}
                              </span>
                              <span className="sr-only">
                                {headToHeadSort === "winRate" && headToHeadSortDirection === "desc"
                                  ? " sorted high to low"
                                  : headToHeadSort === "winRate" && headToHeadSortDirection === "asc"
                                    ? " sorted low to high"
                                    : " sortable"}
                              </span>
                            </button>
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border text-muted-foreground">
                      {headToHeadRows.map((row) => (
                        <tr key={row.opponentId} className="hover:bg-muted/50">
                          <td className="px-3 py-3 font-semibold text-foreground">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Link
                                href={`/players/insights?player=${row.opponentId}&sort=${
                                  HEAD_TO_HEAD_TOTALS_VISIBLE ? headToHeadSort : "winRate"
                                }`}
                                className="underline-offset-4 hover:text-muted-foreground hover:underline"
                                aria-label={`View ${row.opponentName}'s head-to-head ledger`}
                              >
                                {row.opponentName}
                              </Link>
                              {typeof selectedPlayerId === "number" && (
                                <Link
                                  href={`/matchup?a=${selectedPlayerId}&b=${row.opponentId}`}
                                  className="text-xs text-primary hover:underline underline-offset-4 whitespace-nowrap"
                                  aria-label={`View full head-to-head between you and ${row.opponentName}`}
                                >
                                  H2H →
                                </Link>
                              )}
                            </div>
                          </td>
                          {HEAD_TO_HEAD_TOTALS_VISIBLE ? (
                            <>
                              <td className="px-3 py-3">{row.total}</td>
                              <td className="px-3 py-3 text-emerald-600">{row.wins}</td>
                              <td className="px-3 py-3 text-rose-600">{row.losses}</td>
                            </>
                          ) : (
                            <td className="px-3 py-3">{percentageFormatter.format(row.winRate)}</td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

