"use client";

import { Fragment, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { FaAward, FaFireFlameSimple, FaTrophy } from "react-icons/fa6";
import type { MmrConfig, Player } from "@/lib/types";
import { getRatingTier } from "@/lib/ratingTiers";
import { cn } from "@/lib/utils";
import { rankStyle } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { useAuthGate } from "@/components/auth/useAuthGate";
import LeaderboardSettings from "../LeaderboardSettings";
import MatchRecordModal from "../MatchRecordModal";
import PageWrapper from "../PageWrapper";

type LeaderboardClientProps = {
  players: Player[];
  tableRows: Array<{
    id: number;
    name: string;
    played: number;
    wins: number;
    losses: number;
    rating: number;
    uniqueOpponents: number;
    winRate: number;
    currentWinStreak: number;
    lastPlayedAt: string | null;
    tournamentWinner: boolean;
    eloDelta7d: number;
    recentForm: boolean[];
    rankDelta: number;
  }>;
  seasonCountdown: string | null;
  leaderboardTotalsVisible: boolean;
  placementRulesActive: boolean;
  streakThreshold: number;
  mmrConfig?: MmrConfig;
  lastPlayedCutoff: number;
  seasonWinsByPlayerId: Record<number, number[]>;
  topContent?: ReactNode;
  bottomContent?: ReactNode;
};


const percentageFormatter = new Intl.NumberFormat("en-US", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export default function LeaderboardClient({
  players,
  tableRows,
  seasonCountdown,
  leaderboardTotalsVisible,
  placementRulesActive,
  streakThreshold,
  mmrConfig,
  lastPlayedCutoff,
  seasonWinsByPlayerId,
  topContent,
  bottomContent,
}: LeaderboardClientProps) {
  const [isMatchRecordOpen, setIsMatchRecordOpen] = useState(false);
  const [expandedRowId, setExpandedRowId] = useState<number | null>(null);
  const searchParams = useSearchParams();
  const hideRankMovement = searchParams.get("hideRankMovement") === "true";
  const { token, isAuthEnabled, ensureAuthenticated } = useAuthGate();
  const isLocked = isAuthEnabled && !token;

  const handleNewClick = () => {
    if (!ensureAuthenticated("Sign in to record matches")) return;
    setIsMatchRecordOpen(true);
  };

  return (
    <PageWrapper
      title="Leaderboard"
      className="max-w-5xl"
    >
      {topContent}
      <article aria-labelledby="leaderboard-rankings" className="rounded-3xl border border-border bg-card p-3 shadow-sm sm:p-6">
        <section aria-labelledby="controls-heading" className="flex flex-col gap-3">
          <h2 id="controls-heading" className="sr-only">
            Actions and filters
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="lg"
              className={cn(
                "flex-1 min-w-fit max-w-xs rounded-2xl text-base",
                isLocked && "opacity-50 cursor-not-allowed",
              )}
              onClick={handleNewClick}
              aria-label="Record a match"
              aria-disabled={isLocked || undefined}
              title={isLocked ? "Sign in to record matches" : "Record a match"}
            >
              New
            </Button>
            <div className="flex flex-1 min-w-fit max-w-xs items-center gap-3">
              {seasonCountdown ? (
                <span className="rounded-full bg-muted px-3 py-2 font-stats text-sm font-semibold text-muted-foreground">
                  {seasonCountdown}
                </span>
              ) : null}
              <LeaderboardSettings placementRulesActive={placementRulesActive} />
            </div>
          </div>
        </section>

        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full divide-y divide-border" id="leaderboard-rankings">
            <thead>
              <tr className="text-left font-stats text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                <th className="px-2 py-2 text-center sm:px-3">Rank</th>
                <th className="px-2 py-2 sm:px-3">Player</th>
                <th className="px-2 py-2 sm:px-3">ELO</th>
                <th className="px-2 py-2 sm:px-3">Win rate</th>
                {leaderboardTotalsVisible ? (
                  <>
                    <th className="px-2 py-2 sm:px-3">Played</th>
                    <th className="px-2 py-2 sm:px-3">Won</th>
                    <th className="px-2 py-2 sm:px-3">Lost</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm text-foreground">
              {tableRows.map((row, index) => {
                const rank = index + 1;
                const rankClassName = `${rankStyle.size} ${rankStyle.text}`;
                const ratingTier = getRatingTier(row.rating, mmrConfig);
                const lastPlayedTime = row.lastPlayedAt ? new Date(row.lastPlayedAt).getTime() : null;
                const recentlyActive = lastPlayedTime !== null && lastPlayedTime >= lastPlayedCutoff;
                const onHotStreak = row.currentWinStreak >= streakThreshold && recentlyActive;
                const isExpanded = expandedRowId === row.id;
                const colSpan = leaderboardTotalsVisible ? 7 : 4;
                const toggleExpand = () =>
                  setExpandedRowId(isExpanded ? null : row.id);
                return (
                  <Fragment key={row.id}>
                    <tr
                      className={cn(
                        "cursor-pointer select-none transition-colors duration-100",
                        "hover:bg-muted/60",
                        isExpanded ? "bg-muted/80" : "even:bg-muted/20",
                      )}
                      onClick={toggleExpand}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleExpand();
                        }
                      }}
                      tabIndex={0}
                      aria-expanded={isExpanded}
                    >
                      <td className="px-2 py-3 text-center sm:px-3">
                        <span className="inline-flex flex-col items-center gap-0.5">
                          <span className={`inline-block leading-none ${rankClassName}`}>{rank}</span>
                          {!hideRankMovement && row.rankDelta > 0 && (
                            <span className="font-stats text-[10px] leading-none text-emerald-500"><span className="inline-block align-top text-[8px]">↑</span>{row.rankDelta}</span>
                          )}
                          {!hideRankMovement && row.rankDelta < 0 && (
                            <span className="font-stats text-[10px] leading-none text-rose-500"><span className="inline-block align-top text-[8px]">↓</span>{Math.abs(row.rankDelta)}</span>
                          )}
                          {!hideRankMovement && row.rankDelta === 0 && (
                            <span className="font-stats text-[10px] leading-none text-muted-foreground">—</span>
                          )}
                        </span>
                      </td>
                      <td className="px-2 py-3 text-base text-foreground sm:px-3">
                        <div className="flex flex-col items-start">
                          <Link
                            href={`/players/insights?player=${row.id}`}
                            className="group inline-flex items-center font-semibold"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="underline-offset-4 group-hover:underline group-focus-visible:underline">
                              {row.name}
                            </span>
                            {(seasonWinsByPlayerId[row.id] ?? []).map((seasonId) => (
                              <span
                                key={seasonId}
                                className="ml-2 inline-flex items-center text-amber-500"
                                title={`Season ${seasonId} winner`}
                              >
                                <FaAward className="h-4 w-4" aria-hidden="true" />
                                <span className="sr-only">Season {seasonId} winner</span>
                              </span>
                            ))}
                            {row.tournamentWinner ? (
                              <span
                                className="ml-2 inline-flex items-center text-amber-500"
                                title="Tournament winner"
                              >
                                <FaTrophy className="h-4 w-4" aria-hidden="true" />
                                <span className="sr-only">Tournament winner</span>
                              </span>
                            ) : null}
                            {onHotStreak ? (
                              <span
                                className="ml-2 inline-flex items-center text-orange-500 dark:text-orange-400"
                                title={`${row.currentWinStreak} streak`}
                              >
                                <FaFireFlameSimple className="h-4 w-4" aria-hidden="true" />
                                <span className="sr-only">On a hot streak</span>
                              </span>
                            ) : null}
                          </Link>
                          <Link
                            href={`/players/compare?a=${row.id}`}
                            className="ml-2 rounded px-1.5 py-0.5 font-stats text-[10px] font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                            onClick={(e) => e.stopPropagation()}
                            title={`Compare ${row.name} with another player`}
                            aria-label={`Compare ${row.name}`}
                          >
                            Compare
                          </Link>
                        </div>
                      </td>
                      <td className="px-2 py-3 font-stats text-foreground sm:px-3">
                        <span className="flex items-center gap-2" title={`${ratingTier.label} tier`}>
                          <span
                            className={`h-3 w-3 rounded-full ${ratingTier.dotClassName}`}
                            aria-hidden="true"
                          />
                          <span className="sr-only">{ratingTier.label} tier</span>
                          {Math.round(row.rating)}
                        </span>
                      </td>
                      <td className="px-2 py-3 sm:px-3">
                        <span className="font-stats text-foreground">
                          {percentageFormatter.format(row.winRate)}
                        </span>
                      </td>
                      {leaderboardTotalsVisible ? (
                        <>
                          <td className="px-2 py-3 sm:px-3">
                            <Link
                              href={`/players/insights?player=${row.id}&sort=games`}
                              className="font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                              aria-label={`View ${row.name}'s head-to-head ledger sorted by games played`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {row.played}
                            </Link>
                          </td>
                          <td className="px-2 py-3 sm:px-3">
                            <Link
                              href={`/players/insights?player=${row.id}&sort=wins`}
                              className="font-semibold text-emerald-600 underline-offset-4 hover:text-emerald-700 hover:underline"
                              aria-label={`View ${row.name}'s head-to-head ledger sorted by wins`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {row.wins}
                            </Link>
                          </td>
                          <td className="px-2 py-3 sm:px-3">
                            <Link
                              href={`/players/insights?player=${row.id}&sort=losses`}
                              className="font-semibold text-rose-600 underline-offset-4 hover:text-rose-700 hover:underline"
                              aria-label={`View ${row.name}'s head-to-head ledger sorted by losses`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {row.losses}
                            </Link>
                          </td>
                        </>
                      ) : null}
                    </tr>
                    {isExpanded && (
                      <tr className="bg-muted/40">
                        <td colSpan={colSpan} className="px-4 py-2 align-middle">
                          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                            <div className="flex items-center gap-2">
                              <span className="font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                                7d ELO
                              </span>
                              <span
                                className={cn(
                                  "font-stats font-semibold",
                                  row.eloDelta7d > 0 && "text-emerald-500",
                                  row.eloDelta7d < 0 && "text-rose-500",
                                  row.eloDelta7d === 0 && "text-muted-foreground",
                                )}
                              >
                                {row.eloDelta7d > 0 ? `+${row.eloDelta7d}` : row.eloDelta7d === 0 ? "—" : row.eloDelta7d}
                              </span>
                            </div>
                            {row.recentForm.length > 0 && (
                              <div className="flex items-center gap-2">
                                <span className="font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                                  Form
                                </span>
                                <div className="flex gap-1" aria-label={`Recent form: ${row.recentForm.map((w) => (w ? "W" : "L")).join(" ")}`}>
                                  {row.recentForm.map((win, i) => (
                                    <span
                                      key={i}
                                      className={cn(
                                        "h-2.5 w-2.5 rounded-full",
                                        win ? "bg-emerald-500" : "bg-rose-500/70",
                                      )}
                                      aria-hidden="true"
                                    />
                                  ))}
                                </div>
                              </div>
                            )}
                            {row.currentWinStreak > 1 && (
                              <div className="flex items-center gap-2">
                                <span className="font-stats text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                                  Streak
                                </span>
                                <span className="font-stats font-semibold text-orange-400">
                                  {row.currentWinStreak}W
                                </span>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {tableRows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-sm text-muted-foreground">
                    No players or matches found. Add a match to populate the leaderboard.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>

      {bottomContent}
      <MatchRecordModal
        isOpen={isMatchRecordOpen}
        onOpenChange={setIsMatchRecordOpen}
        players={players}
        mmrConfig={mmrConfig}
      />
    </PageWrapper>
  );
}
