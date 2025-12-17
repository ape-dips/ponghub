"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import PlayerSearchSelect from "@/app/components/PlayerSearchSelect";
import { computePlayerAchievements, type PlayerAchievement } from "@/lib/achievements";
import type { MatchRecord, Player } from "@/lib/types";
import {
  computePlayerInsights,
  type EloTimelinePoint,
  type HeadToHeadEntry,
  type OpponentInsight,
} from "@/lib/playerStats";
import { isFeatureEnabled } from "@/lib/featureToggles";

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

type InsightsTab = "stats" | "achievements" | "head-to-head";
type HeadToHeadSortKey = "games" | "wins" | "losses" | "winRate";
type HeadToHeadRow = HeadToHeadEntry & { winRate: number };

type PlayerInsightsProps = {
  players: Player[];
  matches: MatchRecord[];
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

const RATING_TIER_THRESHOLDS = [0, 300, 500, 700, 1000, 1300, 1600, 1900];
const HEAD_TO_HEAD_ENABLED = isFeatureEnabled("headToHeadTab");
const MATCH_TOTALS_VISIBLE = isFeatureEnabled("leaderboardMatchTotals");
const HEAD_TO_HEAD_TOTALS_VISIBLE = MATCH_TOTALS_VISIBLE;

export default function PlayerInsights({
  players,
  matches,
  initialPlayerId,
  initialTab,
  initialHeadToHeadSort,
}: PlayerInsightsProps) {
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

  const insights = useMemo(() => {
    if (typeof selectedPlayerId !== "number") {
      return null;
    }
    return computePlayerInsights(selectedPlayerId, players, matches);
  }, [selectedPlayerId, players, matches]);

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

  const displayEloHistory = useMemo(() => {
    const limit = 20;
    if (fullEloHistory.length === 0) {
      return [];
    }
    if (fullEloHistory.length <= limit + 1) {
      return fullEloHistory;
    }
    return fullEloHistory.slice(-(limit + 1));
  }, [fullEloHistory]);

  if (players.length === 0) {
    return (
      <p className="text-sm text-zinc-600">
        Add a player first to unlock the insights dashboard.
      </p>
    );
  }

  const hasTimeline = displayEloHistory.length > 1;
  const summaryGridClass = MATCH_TOTALS_VISIBLE ? "grid gap-6 md:grid-cols-3" : "grid gap-6 md:grid-cols-2";

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-zinc-900">Player insights</h2>
            <p className="text-sm text-zinc-600">
              Choose a player to explore ELO trends, head-to-head highlights, and win rates.
            </p>
          </div>
          <div className="w-full max-w-xs">
            <PlayerSearchSelect
              players={sortedPlayers}
              value={selectedPlayerId}
              onChange={setSelectedPlayerId}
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
                Insights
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
                <InsightStat label="Win rate" value={percentageFormatter.format(insights.winRate)} />
                {MATCH_TOTALS_VISIBLE ? (
                  <InsightStat
                    label="Record"
                    value={`${insights.wins}-${insights.losses}`}
                    helper={`${insights.totalMatches} matches`}
                  />
                ) : null}
                <InsightStat
                  label="Current ELO"
                  value={numberFormatter.format(insights.currentRating)}
                  helper={`Best ${numberFormatter.format(insights.bestRating)} • Worst ${numberFormatter.format(insights.worstRating)}`}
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
            <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm lg:col-span-2 insights-chart-card">
              <header className="flex flex-col gap-1">
                <h3 className="text-lg font-semibold text-zinc-900">Historic ELO rating</h3>
                <p className="text-sm text-zinc-600">
                  Track how {insights.player.name}&apos;s rating evolved after each logged match.
                </p>
              </header>
              <div className="mt-6 -mx-3 px-3 sm:-mx-5 sm:px-5 insights-chart-wrapper">
                {hasTimeline ? (
                  <EloHistoryChart timeline={displayEloHistory} />
                ) : (
                  <p className="text-sm text-zinc-600">
                    Not enough matches yet to draw an ELO trend. Log a few games and check back!
                  </p>
                )}
              </div>
            </section>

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
                            href={`/players/insights?player=${row.opponentId}&tab=head-to-head&sort=${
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
  value: string;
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

type EloHistoryChartProps = {
  timeline: EloTimelinePoint[];
};

function EloHistoryChart({ timeline }: EloHistoryChartProps) {
  const points = timeline.filter((point) => point.result !== "initial");
  if (points.length === 0) {
    return <p className="text-sm text-zinc-600">Not enough matches to chart yet.</p>;
  }
  const ratings = points.map((point) => point.rating);
  const minRating = Math.min(...ratings);
  const maxRating = Math.max(...ratings);
  const width = Math.max(points.length - 1, 1);

  const leftPadding = -150;
  const rightPadding = -150;
  const topPadding = 6;
  const bottomPadding = 6;

  const axisLabelInset = 3;
  const tickLength = 1.5;

  const chartWidth = 100 - leftPadding - rightPadding;
  const chartHeight = 100 - topPadding - bottomPadding;

  const thresholdBuffer = 150;
  const tierCandidates = RATING_TIER_THRESHOLDS.filter(
    (value) => value >= minRating - thresholdBuffer && value <= maxRating + thresholdBuffer,
  );

  const extentValues = [...tierCandidates, minRating, maxRating];
  const paddedMin = Math.min(...extentValues);
  const paddedMax = Math.max(...extentValues);
  const range = Math.max(paddedMax - paddedMin, 50);

  const mapX = (index: number) =>
    leftPadding + (index / width) * chartWidth;

  const mapY = (rating: number) => {
    if (range === 0) {
      return topPadding + chartHeight / 2;
    }
    const normalized = (rating - paddedMin) / range;
    return topPadding + (1 - normalized) * chartHeight;
  };

  const coordinates = points.map((point, index) => {
    const x = mapX(index);
    const y = mapY(point.rating);
    return {
      x,
      y,
      point,
    };
  });

  const linePath = coordinates
    .map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");

  const areaPath = [
    `${leftPadding.toFixed(2)},${(topPadding + chartHeight).toFixed(2)}`,
    ...coordinates.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`),
    `${(leftPadding + chartWidth).toFixed(2)},${(topPadding + chartHeight).toFixed(2)}`,
  ].join(" ");

  const boundaryValues = [Math.round(paddedMax), Math.round(paddedMin)];

  const rawTicks = [...new Set([...tierCandidates, ...boundaryValues])]
    .filter((value) => value >= paddedMin && value <= paddedMax)
    .sort((a, b) => b - a);

  const axisTicks = rawTicks.map((value) => {
    return {
      value,
      y: mapY(value),
      label: numberFormatter.format(Math.round(value)),
      isTier: RATING_TIER_THRESHOLDS.includes(Math.round(value)),
    };
  });

  return (
    <div className="space-y-4 w-full">
      <svg viewBox="0 0 100 100" className="insights-chart-svg h-48 w-full">
        <defs>
          <linearGradient id="eloGradient" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="rgba(244,63,94,0.45)" />
            <stop offset="100%" stopColor="rgba(244,63,94,0)" />
          </linearGradient>
        </defs>

        <line
          x1={leftPadding}
          y1={topPadding}
          x2={leftPadding}
          y2={topPadding + chartHeight}
          stroke="#d4d4d8"
          strokeWidth={0.5}
        />

        {axisTicks.map(({ y, label, isTier }, index) => (
          <g key={`${label}-${index}`}>
            <line
              x1={leftPadding}
              y1={y}
              x2={leftPadding + chartWidth}
              y2={y}
              stroke={isTier ? "#cbd5f5" : "#e4e4e7"}
              strokeWidth={isTier ? 0.6 : 0.3}
              strokeDasharray={isTier ? undefined : "1.5 1.5"}
            />
            <line
              x1={leftPadding}
              y1={y}
              x2={leftPadding + tickLength}
              y2={y}
              stroke="#d4d4d8"
              strokeWidth={0.5}
            />
            <text
              x={leftPadding + axisLabelInset}
              y={y + 2}
              fontSize="4"
              fill={isTier ? "#1e293b" : "#71717a"}
              textAnchor="start"
            >
              {label}
            </text>
          </g>
        ))}

        <polygon
          points={areaPath}
          fill="url(#eloGradient)"
          fillOpacity={0.35}
        />
        <polyline
          points={linePath}
          fill="none"
          stroke="#c81a32"
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      <div className="flex flex-col gap-2">
        {points.slice(-5).map((point) => (
          <div key={point.matchId} className="flex items-center justify-between text-sm text-zinc-700">
            <span className="font-semibold text-zinc-900">
              {point.result === "win" ? "Win" : "Loss"} vs {point.opponentName}
            </span>
            <span className="text-xs text-zinc-500">
              {dateFormatter.format(new Date(point.playedAt))} • Rating {numberFormatter.format(point.rating)}
            </span>
          </div>
        ))}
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
