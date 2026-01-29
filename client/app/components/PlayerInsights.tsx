"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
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
import PlayerSearchSelect from "@/app/components/PlayerSearchSelect";
import { computePlayerAchievements, type PlayerAchievement } from "@/lib/achievements";
import { API_BASE_URL } from "@/lib/config";
import type { MatchRecord, MmrConfig, Player, PlayerMatchup } from "@/lib/types";
import {
  computePlayerInsights,
  type EloTimelinePoint,
  type HeadToHeadEntry,
  type OpponentInsight,
} from "@/lib/playerStats";
import { getRatingTier } from "@/lib/ratingTiers";
import { isFeatureEnabled } from "@/lib/featureToggles";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

type InsightsTab = "stats" | "achievements" | "head-to-head";
type HeadToHeadSortKey = "games" | "wins" | "losses" | "winRate";
type HeadToHeadRow = HeadToHeadEntry & { winRate: number };

type PlayerInsightsProps = {
  players: Player[];
  matches: MatchRecord[];
  mmrConfig?: MmrConfig;
  initialPlayerId?: number;
  initialTab?: InsightsTab;
  initialHeadToHeadSort?: HeadToHeadSortKey;
};

const DEFAULT_LOCALE = "en-US";

const dateFormatter = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
  dateStyle: "medium",
});

const percentageFormatter = new Intl.NumberFormat(DEFAULT_LOCALE, {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const numberFormatter = new Intl.NumberFormat(DEFAULT_LOCALE, {
  maximumFractionDigits: 0,
});

const chartDateFormatter = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
  month: "short",
  day: "numeric",
});

const chartDateTimeFormatter = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
  dateStyle: "medium",
  timeStyle: "short",
});

const eloDeltaFormatter = new Intl.NumberFormat(DEFAULT_LOCALE, {
  signDisplay: "always",
  maximumFractionDigits: 0,
});

const weekdayFormatterLong = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
  weekday: "long",
  timeZone: "UTC",
});

const weekdayFormatterShort = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
  weekday: "short",
  timeZone: "UTC",
});

const hourFormatter = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
  hour: "numeric",
  timeZone: "UTC",
});

const listFormatter = new Intl.ListFormat(DEFAULT_LOCALE, {
  style: "long",
  type: "conjunction",
});

const WEEKDAY_REFERENCE_DATES = Array.from({ length: 7 }, (_, index) => new Date(Date.UTC(2025, 0, 5 + index)));
const HOUR_REFERENCE_DATES = Array.from({ length: 24 }, (_, hour) => new Date(Date.UTC(2025, 0, 1, hour)));

const WEEKDAY_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const ELO_CHART_MATCH_LIMIT = 20;

function formatWeekday(dayIndex: number, style: "long" | "short" = "long") {
  const reference = WEEKDAY_REFERENCE_DATES[dayIndex] ?? WEEKDAY_REFERENCE_DATES[0];
  return style === "short" ? weekdayFormatterShort.format(reference) : weekdayFormatterLong.format(reference);
}

function formatHour(hour: number) {
  const reference = HOUR_REFERENCE_DATES[hour] ?? HOUR_REFERENCE_DATES[0];
  return hourFormatter.format(reference);
}

function formatDateRangeSummary(start: string | null, end: string | null) {
  if (!start || !end) {
    return null;
  }

  const startDate = new Date(start);
  const endDate = new Date(end);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return null;
  }

  const sameDay = startDate.toDateString() === endDate.toDateString();
  const label = sameDay
    ? dateFormatter.format(startDate)
    : `${dateFormatter.format(startDate)} – ${dateFormatter.format(endDate)}`;

  return {
    label,
    isRange: !sameDay,
  } as const;
}

function describeStreak(count: number, start: string | null, end: string | null) {
  if (count === 0) {
    return "Log wins to build streak data.";
  }

  const rangeSummary = formatDateRangeSummary(start, end);
  if (!rangeSummary) {
    return count === 1 ? "Single win recorded." : `${count} wins captured.`;
  }

  if (count === 1) {
    return `Single win on ${rangeSummary.label}.`;
  }

  return rangeSummary.isRange
    ? `${count} wins between ${rangeSummary.label}.`
    : `${count} wins on ${rangeSummary.label}.`;
}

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

export default function PlayerInsights({
  players,
  matches,
  mmrConfig,
  initialPlayerId,
  initialTab,
  initialHeadToHeadSort,
}: PlayerInsightsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const sortedPlayers = useMemo(
    () => [...players].sort((a, b) => collator.compare(a.name, b.name)),
    [players],
  );

  const fallbackPlayerId = sortedPlayers[0]?.id ?? "";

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

  const [matchupsByPlayer, setMatchupsByPlayer] = useState<Record<number, PlayerMatchup[]>>({});
  const [isLoadingMatchups, setIsLoadingMatchups] = useState(false);

  useEffect(() => {
    if (typeof selectedPlayerId !== "number") {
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

  const selectedMatchups = typeof selectedPlayerId === "number" ? matchupsByPlayer[selectedPlayerId] ?? [] : undefined;

  const insights = useMemo(() => {
    if (typeof selectedPlayerId !== "number") {
      return null;
    }
    return computePlayerInsights(selectedPlayerId, players, matches, selectedMatchups, mmrConfig);
  }, [selectedPlayerId, players, matches, selectedMatchups, mmrConfig]);

  const normalizedInitialTab: InsightsTab =
    initialTab === "achievements"
      ? "achievements"
      : initialTab === "head-to-head" && HEAD_TO_HEAD_ENABLED
        ? "head-to-head"
        : "stats";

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

  const [activeTab, setActiveTab] = useState<InsightsTab>(
    HEAD_TO_HEAD_ENABLED
      ? normalizedInitialTab
      : normalizedInitialTab === "head-to-head"
        ? "stats"
        : normalizedInitialTab,
  );
  const [headToHeadSort, setHeadToHeadSort] = useState<HeadToHeadSortKey>(normalizedInitialHeadToHeadSort);
  const [headToHeadSortDirection, setHeadToHeadSortDirection] = useState<"asc" | "desc">("desc");

  useEffect(() => {
    const nextTab = HEAD_TO_HEAD_ENABLED
      ? normalizedInitialTab
      : normalizedInitialTab === "head-to-head"
        ? "stats"
        : normalizedInitialTab;

    const timeoutId = window.setTimeout(() => {
      setActiveTab((previous) => (previous === nextTab ? previous : nextTab));
      setHeadToHeadSort(normalizedInitialHeadToHeadSort);
      setHeadToHeadSortDirection("desc");
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [selectedPlayerId, normalizedInitialTab, normalizedInitialHeadToHeadSort]);

  const achievements = useMemo(() => {
    if (typeof selectedPlayerId !== "number") {
      return [];
    }
    return computePlayerAchievements(selectedPlayerId, matches);
  }, [selectedPlayerId, matches]);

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
    setHeadToHeadSort((current) => {
      if (current === key) {
        setHeadToHeadSortDirection((direction) => (direction === "desc" ? "asc" : "desc"));
        return current;
      }

      setHeadToHeadSortDirection("desc");
      return key;
    });
  };

  const sortIndicator = (key: HeadToHeadSortKey) => {
    if (headToHeadSort !== key) {
      return "↕";
    }
    return headToHeadSortDirection === "desc" ? "↓" : "↑";
  };

  const fullEloHistory = useMemo(() => insights?.eloHistory ?? [], [insights]);

  const limitedEloHistory = useMemo(() => {
    if (fullEloHistory.length === 0) {
      return [] as EloTimelinePoint[];
    }
    const sliceSize = Math.min(fullEloHistory.length, ELO_CHART_MATCH_LIMIT + 1);
    return fullEloHistory.slice(-sliceSize);
  }, [fullEloHistory]);

  const eloChartData = useMemo(() => {
    if (limitedEloHistory.length === 0) {
      return [] as EloChartDatum[];
    }

    return limitedEloHistory.map((point, index) => {
      const previous = index > 0 ? limitedEloHistory[index - 1] : null;
      const ratingDelta = previous ? point.rating - previous.rating : 0;
      const playedAt = point.result === "initial" ? null : point.playedAt;
      const label = point.result === "initial" || !playedAt
        ? "Start"
        : chartDateFormatter.format(new Date(playedAt));

      return {
        label,
        rating: Math.round(point.rating),
        ratingDelta,
        opponentName: point.opponentName,
        result: point.result,
        playedAt,
        score: point.score,
      } satisfies EloChartDatum;
    });
  }, [limitedEloHistory]);

  const chartMatchesCount = Math.max(Math.min(eloChartData.length - 1, ELO_CHART_MATCH_LIMIT), 0);
  const hasTimeline = eloChartData.length > 1;
  const chartDelta = hasTimeline ? eloChartData[eloChartData.length - 1].rating - eloChartData[0].rating : 0;
  const TrendIcon = chartDelta >= 0 ? TrendingUp : TrendingDown;

  const eloChartConfig = useMemo<ChartConfig>(() => {
    return {
      rating: {
        label: "ELO rating",
        color: "hsl(222, 47%, 18%)",
      },
    } satisfies ChartConfig;
  }, []);

  const [eloMinDomain, eloMaxDomain] = useMemo(() => {
    if (eloChartData.length === 0) {
      return [0, 0] as const;
    }
    const values = eloChartData.map((point) => point.rating);
    const minValue = Math.min(...values);
    const maxValue = Math.max(...values);
    const padding = 100;
    const paddedMin = Math.floor((minValue - padding) / 100) * 100;
    const paddedMax = Math.ceil((maxValue + padding) / 100) * 100;
    return [paddedMin, paddedMax] as const;
  }, [eloChartData]);

  if (players.length === 0) {
    return (
      <p className="text-sm text-zinc-600">
        Add a player first to unlock the stats dashboard.
      </p>
    );
  }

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

  const weekdayChartConfig = useMemo<ChartConfig>(() => {
    return {
      day: {
        label: "Matches logged",
        color: "hsl(212, 39%, 23%)",
      },
    } satisfies ChartConfig;
  }, []);

  const hourlyChartConfig = useMemo<ChartConfig>(() => {
    return {
      count: {
        label: "Matches logged",
        color: "hsl(199, 89%, 48%)",
      },
    } satisfies ChartConfig;
  }, []);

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
  const ratingTier = insights ? getRatingTier(insights.currentRating) : null;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-zinc-900">Player stats</h2>
            <p className="text-sm text-zinc-600">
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
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("stats")}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                  activeTab === "stats"
                    ? "bg-zinc-900 text-white"
                    : "border border-zinc-300 text-zinc-600 hover:border-zinc-900 hover:text-zinc-900"
                }`}
              >
                Stats
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("achievements")}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                  activeTab === "achievements"
                    ? "bg-zinc-900 text-white"
                    : "border border-zinc-300 text-zinc-600 hover:border-zinc-900 hover:text-zinc-900"
                }`}
              >
                Achievements
              </button>
              {HEAD_TO_HEAD_ENABLED ? (
                <button
                  type="button"
                  onClick={() => setActiveTab("head-to-head")}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                    activeTab === "head-to-head"
                      ? "bg-zinc-900 text-white"
                      : "border border-zinc-300 text-zinc-600 hover:border-zinc-900 hover:text-zinc-900"
                  }`}
                >
                  Head-to-head
                </button>
              ) : null}
            </div>
            {activeTab === "stats" ? (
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
            ) : (
              <p className="text-sm text-zinc-600">
                Browsing the badge wall for {insights.player.name}. Scroll down for the full list.
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-zinc-600">
            Pick a player to view tailored stats.
          </p>
        )}
      </div>

      {insights ? (
        activeTab === "stats" ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr),minmax(0,1fr)] insights-layout-grid">
            <Card className="rounded-2xl border border-zinc-200 bg-white shadow-sm lg:col-span-2">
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
              </CardHeader>
              <CardContent className="pt-2">
                {hasTimeline ? (
                  <ChartContainer
                    config={eloChartConfig}
                    className="w-full rounded-2xl border border-zinc-100 bg-zinc-50 p-4"
                  >
                    <LineChart
                      accessibilityLayer
                      data={eloChartData}
                      margin={{ left: 40, right: 16, bottom: 12, top: 16 }}
                    >
                      <CartesianGrid vertical={false} stroke="#d4d4d8" strokeDasharray="3 3" />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        width={48}
                        tick={{ fill: "#4b5563", fontSize: 12 }}
                        domain={[eloMinDomain, eloMaxDomain]}
                        tickFormatter={(value: number) => numberFormatter.format(Math.round(value))}
                      />
                      <XAxis
                        dataKey="label"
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
                ) : (
                  <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 text-sm text-zinc-500">
                    Not enough matches yet to chart rating movement. Record a few games to unlock the trendline.
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-zinc-200 bg-white shadow-sm insights-weekly-card">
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
                  <ChartContainer
                    config={weekdayChartConfig}
                    className="w-full rounded-2xl border border-zinc-100 bg-zinc-50 p-4"
                  >
                    <BarChart
                      accessibilityLayer
                      data={dayOfWeekActivity.ordered}
                      margin={{ top: 12, left: 8, right: 8, bottom: 8 }}
                    >
                      <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="#d4d4d8" />
                      <XAxis
                        dataKey="shortLabel"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={10}
                        tick={{ fill: "#4b5563", fontSize: 12 }}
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
                ) : (
                  <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 text-sm text-zinc-500">
                    Add weekday matches to highlight cadence.
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-zinc-200 bg-white shadow-sm insights-hourly-card">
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
                  <ChartContainer
                    config={hourlyChartConfig}
                    className="w-full rounded-2xl border border-zinc-100 bg-zinc-50 p-4"
                  >
                    <BarChart
                      accessibilityLayer
                      data={hourlyActivity.daytime}
                      margin={{ top: 12, left: 8, right: 8, bottom: 8 }}
                      barCategoryGap={0}
                    >
                      <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="#d4d4d8" />
                      <XAxis
                        dataKey={(bucket: HourActivityBucket) => formatHour(bucket.hour)}
                        tickLine={false}
                        axisLine={false}
                        tickMargin={10}
                        tick={{ fill: "#4b5563", fontSize: 12 }}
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
                ) : (
                  <div className="flex h-64 w-full items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 text-sm text-zinc-500">
                    Log a few matches to visualize the daily rhythm.
                  </div>
                )}
              </CardContent>
            </Card>

            <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm insights-dominators-card">
              <header className="flex flex-col gap-1">
                <h3 className="text-lg font-semibold text-zinc-900">Players who dominate them</h3>
                <p className="text-sm text-zinc-600">
                  Opponents with a winning record when facing {insights.player.name}.
                </p>
              </header>
              <div className="mt-4 space-y-3">
                {insights.dominators.length === 0 ? (
                  <p className="text-sm text-emerald-600">
                    Nobody has their number yet. Keep the streak alive!
                  </p>
                ) : (
                  insights.dominators.map((record) => (
                    <OpponentRow key={record.opponentId} record={record} direction="against" />
                  ))
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm insights-victims-card">
              <header className="flex flex-col gap-1">
                <h3 className="text-lg font-semibold text-zinc-900">Players they dominate</h3>
                <p className="text-sm text-zinc-600">
                  Favorable matchups where {insights.player.name} tends to cruise.
                </p>
              </header>
              <div className="mt-4 space-y-3">
                {insights.victims.length === 0 ? (
                  <p className="text-sm text-zinc-600">No clear victims yet. Balance of power is real.</p>
                ) : (
                  insights.victims.map((record) => (
                    <OpponentRow key={record.opponentId} record={record} direction="for" />
                  ))
                )}
              </div>
            </section>
          </div>
        ) : activeTab === "achievements" ? (
          <section className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
            <header className="space-y-1">
              <h3 className="text-lg font-semibold text-zinc-900">Achievement cabinet</h3>
              <p className="text-sm text-zinc-600">
                Badges earned (and yet to earn) by {insights.player.name}. Keep swinging.
              </p>
            </header>
            <AchievementList achievements={achievements} />
          </section>
        ) : HEAD_TO_HEAD_ENABLED && activeTab === "head-to-head" ? (
          <section className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm insights-headtohead-card">
            <header className="space-y-1">
              <h3 className="text-lg font-semibold text-zinc-900">Head-to-head ledger</h3>
              <p className="text-sm text-zinc-600">
                Every rival {insights.player.name} has faced, sorted by how many battles they&apos;ve fought.
              </p>
            </header>
            {isLoadingMatchups ? (
              <p className="text-sm text-zinc-500">Refreshing matchup stats…</p>
            ) : null}
            {headToHeadRows.length === 0 ? (
              <p className="text-sm text-zinc-600">
                No rivalries logged yet. Record a few matches to unlock the head-to-head breakdown.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-zinc-200 text-sm">
                  <thead>
                    <tr className="text-left text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
                      <th className="px-3 py-2">Opponent</th>
                      {HEAD_TO_HEAD_TOTALS_VISIBLE ? (
                        <>
                          <th className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => updateHeadToHeadSort("games")}
                              className={`inline-flex items-center gap-1 font-semibold transition ${
                                headToHeadSort === "games"
                                  ? "text-zinc-900"
                                  : "text-zinc-600 hover:text-zinc-900"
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
                                  ? "text-zinc-900"
                                  : "text-zinc-600 hover:text-zinc-900"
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
                                  ? "text-zinc-900"
                                  : "text-zinc-600 hover:text-zinc-900"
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
                                ? "text-zinc-900"
                                : "text-zinc-600 hover:text-zinc-900"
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
                  <tbody className="divide-y divide-zinc-100 text-zinc-700">
                    {headToHeadRows.map((row) => (
                      <tr key={row.opponentId} className="hover:bg-zinc-50">
                        <td className="px-3 py-3 font-semibold text-zinc-900">
                          <Link
                            href={`/players/stats?player=${row.opponentId}&tab=head-to-head&sort=${
                              HEAD_TO_HEAD_TOTALS_VISIBLE ? headToHeadSort : "winRate"
                            }`}
                            className="underline-offset-4 hover:text-zinc-700 hover:underline"
                            aria-label={`View ${row.opponentName}'s head-to-head ledger`}
                          >
                            {row.opponentName}
                          </Link>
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
        ) : null
      ) : null}
    </div>
  );
}

type InsightStatProps = {
  label: string;
  value: ReactNode;
  helper?: string;
};

function InsightStat({ label, value, helper }: InsightStatProps) {
  return (
    <div className="space-y-1 rounded-xl border border-zinc-100 bg-zinc-50 p-4 shadow-inner">
      <p className="text-xs font-semibold uppercase tracking-[0.35em] text-zinc-500">{label}</p>
      <p className="text-2xl font-semibold text-zinc-900">{value}</p>
      {helper ? <p className="text-xs text-zinc-500">{helper}</p> : null}
    </div>
  );
}

type OpponentRowProps = {
  record: OpponentInsight;
  direction: "for" | "against";
};

const opponentPercentageFormatter = new Intl.NumberFormat(DEFAULT_LOCALE, {
  style: "percent",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

function OpponentRow({ record, direction }: OpponentRowProps) {
  const highlightColor = direction === "against" ? "text-rose-600" : "text-emerald-600";
  const descriptor = direction === "against" ? "Their wins" : "Your wins";
  const recordSummary = direction === "against" ? record.losses : record.wins;
  const rate = direction === "against" ? 1 - record.opponentWinRate : record.opponentWinRate;
  const percentage = opponentPercentageFormatter.format(rate);

  const lastPlayedLabel = record.lastPlayedAt
    ? dateFormatter.format(new Date(record.lastPlayedAt))
    : "Unknown";

  return (
    <div className="flex items-center justify-between rounded-lg border border-zinc-100 bg-zinc-50 px-4 py-3">
      <div>
        <p className="text-sm font-semibold text-zinc-900">{record.opponentName}</p>
        <p className="text-xs text-zinc-500">Last played {lastPlayedLabel}</p>
      </div>
      <div className="text-right">
        <p className={`text-sm font-semibold ${highlightColor}`}>
          {MATCH_TOTALS_VISIBLE
            ? `${recordSummary}-${direction === "against" ? record.wins : record.losses} (${percentage})`
            : percentage}
        </p>
        <p className="text-xs text-zinc-500">
          {descriptor}
          {MATCH_TOTALS_VISIBLE ? ` • ${record.total} matches` : ""}
        </p>
      </div>
    </div>
  );
}

type AchievementListProps = {
  achievements: PlayerAchievement[];
};

const achievementIcons: Record<string, ReactNode> = {
  "paddle-slapper": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="3" y="3" width="6" height="6" fill="#22c55e" />
      <rect x="4" y="4" width="4" height="4" fill="#bbf7d0" />
      <rect x="9" y="6" width="4" height="2" fill="#f97316" />
      <rect x="10" y="8" width="2" height="2" fill="#ea580c" />
    </svg>
  ),
  "edge-lord": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="2" y="2" width="12" height="12" fill="#1e293b" />
      <rect x="2" y="2" width="12" height="2" fill="#facc15" />
      <rect x="2" y="12" width="12" height="2" fill="#facc15" />
      <rect x="2" y="4" width="2" height="8" fill="#facc15" />
      <rect x="12" y="4" width="2" height="8" fill="#facc15" />
      <rect x="6" y="6" width="4" height="4" fill="#38bdf8" />
    </svg>
  ),
  "deuce-goose": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="3" y="3" width="10" height="10" fill="#1d4ed8" />
      <rect x="4" y="4" width="2" height="4" fill="#bfdbfe" />
      <rect x="10" y="8" width="2" height="4" fill="#bfdbfe" />
      <rect x="6" y="6" width="4" height="4" fill="#f8fafc" />
    </svg>
  ),
  "hot-streak": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="4" y="9" width="8" height="4" fill="#f97316" />
      <rect x="5" y="5" width="2" height="4" fill="#facc15" />
      <rect x="7" y="3" width="2" height="6" fill="#f59e0b" />
      <rect x="9" y="6" width="2" height="3" fill="#fb923c" />
      <rect x="6" y="8" width="4" height="3" fill="#fed7aa" />
    </svg>
  ),
  "revenge-smash": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="3" y="5" width="6" height="6" fill="#f87171" />
      <rect x="4" y="6" width="4" height="4" fill="#fee2e2" />
      <rect x="9" y="4" width="3" height="3" fill="#1f2937" />
      <rect x="11" y="6" width="2" height="6" fill="#facc15" />
      <rect x="8" y="9" width="3" height="3" fill="#f97316" />
    </svg>
  ),
  "night-pong": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#020617" />
      <rect x="2" y="2" width="12" height="12" fill="#0f172a" />
      <rect x="4" y="4" width="2" height="2" fill="#38bdf8" />
      <rect x="10" y="6" width="2" height="2" fill="#38bdf8" />
      <rect x="6" y="8" width="4" height="4" fill="#f8fafc" />
      <rect x="3" y="11" width="10" height="1" fill="#1d4ed8" />
    </svg>
  ),
  "century-club": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="2" y="4" width="12" height="8" fill="#334155" />
      <rect x="3" y="5" width="3" height="6" fill="#22c55e" />
      <rect x="6" y="5" width="7" height="6" fill="#475569" />
      <rect x="7" y="6" width="5" height="1" fill="#bae6fd" />
      <rect x="7" y="8" width="5" height="1" fill="#bae6fd" />
      <rect x="7" y="10" width="5" height="1" fill="#bae6fd" />
    </svg>
  ),
  "match-maker": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="3" y="3" width="4" height="4" fill="#f472b6" />
      <rect x="9" y="9" width="4" height="4" fill="#60a5fa" />
      <rect x="3" y="9" width="4" height="4" fill="#f97316" />
      <rect x="9" y="3" width="4" height="4" fill="#22c55e" />
      <rect x="6" y="6" width="4" height="4" fill="#facc15" />
    </svg>
  ),
  "streak-breaker": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="2" y="8" width="12" height="2" fill="#f97316" />
      <rect x="2" y="5" width="3" height="2" fill="#f97316" />
      <rect x="11" y="11" width="3" height="2" fill="#f97316" />
      <rect x="6" y="3" width="4" height="2" fill="#22d3ee" />
      <rect x="6" y="11" width="4" height="2" fill="#22d3ee" />
    </svg>
  ),
  "trophy-hoarder": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="4" y="3" width="8" height="7" fill="#facc15" />
      <rect x="5" y="4" width="6" height="5" fill="#fde68a" />
      <rect x="6" y="10" width="4" height="2" fill="#facc15" />
      <rect x="5" y="12" width="6" height="2" fill="#c2410c" />
      <rect x="6" y="14" width="4" height="1" fill="#92400e" />
    </svg>
  ),
};

function AchievementIcon({ id }: { id: string }) {
  const icon = achievementIcons[id];
  return (
    <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-100 shadow-inner">
      {icon ?? (
        <svg viewBox="0 0 16 16" className="h-10 w-10" shapeRendering="crispEdges">
          <rect width="16" height="16" fill="#0f172a" />
          <rect x="5" y="5" width="6" height="6" fill="#38bdf8" />
          <rect x="6" y="6" width="4" height="4" fill="#e0f2fe" />
        </svg>
      )}
    </div>
  );
}

function AchievementList({ achievements }: AchievementListProps) {
  if (achievements.length === 0) {
    return <p className="text-sm text-zinc-600">No achievements tracked yet.</p>;
  }

  const visibleAchievements = achievements
    .filter((achievement) => achievement.unlocked)
    .sort((a, b) => {
      const aUnlockedAt = a.unlockedAt ? new Date(a.unlockedAt).getTime() : 0;
      const bUnlockedAt = b.unlockedAt ? new Date(b.unlockedAt).getTime() : 0;
      return bUnlockedAt - aUnlockedAt;
    });

  if (visibleAchievements.length === 0) {
    return (
      <p className="text-sm text-zinc-600">
        No badges earned yet. Locked achievements stay hidden until you snag one.
      </p>
    );
  }

  return (
    <div className="grid gap-4">
      {visibleAchievements.map((achievement) => {
        const progressTarget = achievement.progressTarget;
        const rawProgressCurrent = achievement.progressCurrent ?? 0;
        const progressCurrent = typeof progressTarget === "number"
          ? Math.min(rawProgressCurrent, progressTarget)
          : rawProgressCurrent;
        const showProgress =
          typeof progressTarget === "number" || (rawProgressCurrent > 0 && !Number.isNaN(rawProgressCurrent));
        const progressLabel = typeof progressTarget === "number" ? "Progress" : "Times achieved";
        const unlockedOn = achievement.unlockedAt
          ? dateFormatter.format(new Date(achievement.unlockedAt))
          : null;

        return (
          <article
            key={achievement.id}
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm transition"
          >
            <div className="flex items-start gap-4">
              <AchievementIcon id={achievement.id} />
              <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-[0.3em] text-emerald-600">
                    Unlocked
                  </p>
                  <h4 className="text-lg font-semibold text-zinc-900">{achievement.name}</h4>
                  <p className="text-sm text-zinc-600">{achievement.description}</p>
                  {showProgress && (
                    <p className="text-xs text-zinc-500">
                      {progressLabel}: {progressCurrent}
                      {typeof progressTarget === "number" ? `/${progressTarget}` : ""}
                    </p>
                  )}
                </div>
                {unlockedOn ? (
                  <p className="text-xs font-medium text-zinc-500">Unlocked {unlockedOn}</p>
                ) : null}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
