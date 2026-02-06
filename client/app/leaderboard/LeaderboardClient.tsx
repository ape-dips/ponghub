"use client";

import { useState } from "react";
import Link from "next/link";
import { FaAward, FaFireFlameSimple, FaTrophy } from "react-icons/fa6";
import type { MmrConfig, Player, Season } from "@/lib/types";
import { getRatingTier } from "@/lib/ratingTiers";
import { Button } from "@/components/ui/button";
import HideInactiveSwitch from "../components/HideInactiveSwitch";
import HidePlacementSwitch from "../components/HidePlacementSwitch";
import MatchRecordModal from "../components/MatchRecordModal";
import PageWrapper from "../components/PageWrapper";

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
  }>;
  seasonCountdown: string | null;
  leaderboardTotalsVisible: boolean;
  placementRulesActive: boolean;
  streakThreshold: number;
  mmrConfig?: MmrConfig;
  lastPlayedCutoff: number;
  previousSeason: Season | null;
  previousSeasonWinnerId: number | null;
};

const RANK_STYLE_BY_PLACE: Record<number, string> = {
  1: "text-3xl font-black text-amber-500",
  2: "text-2xl font-extrabold text-zinc-800",
  3: "text-xl font-bold text-zinc-700",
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
  previousSeason,
  previousSeasonWinnerId,
}: LeaderboardClientProps) {
  const [isMatchRecordOpen, setIsMatchRecordOpen] = useState(false);

  return (
    <PageWrapper
      title="Leaderboard"
      description="Current season rankings and player statistics"
      className="max-w-5xl"
    >
      <article aria-labelledby="leaderboard-rankings" className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
        <section aria-labelledby="controls-heading" className="flex flex-col gap-3">
          <h2 id="controls-heading" className="sr-only">
            Actions and filters
          </h2>
          <div className="flex flex-wrap items-center gap-4 text-sm text-zinc-700 sm:flex-nowrap sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <Button size="lg" className="rounded-2xl text-base" onClick={() => setIsMatchRecordOpen(true)}>
                Record a match
              </Button>
              {seasonCountdown ? (
                <span className="rounded-full bg-zinc-100 px-3 py-2 text-sm font-semibold text-zinc-600">
                  {seasonCountdown}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3 text-sm text-zinc-700">
              <div className="flex items-center gap-3 rounded-full bg-zinc-100 px-3 py-2">
                <span className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-600">
                  Hide inactive
                </span>
                <HideInactiveSwitch />
              </div>
              {placementRulesActive ? (
                <div className="flex items-center gap-3 rounded-full bg-zinc-100 px-3 py-2">
                  <span className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-600">
                    Hide placement
                  </span>
                  <HidePlacementSwitch />
                </div>
              ) : null}
            </div>
          </div>
        </section>

        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200" id="leaderboard-rankings">
            <thead>
              <tr className="text-left text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
                <th className="px-3 py-2 text-center">Rank</th>
                <th className="px-3 py-2">Player</th>
                <th className="px-3 py-2">ELO</th>
                <th className="px-3 py-2">Win rate</th>
                {leaderboardTotalsVisible ? (
                  <>
                    <th className="px-3 py-2">Played</th>
                    <th className="px-3 py-2">Won</th>
                    <th className="px-3 py-2">Lost</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-sm text-zinc-700">
              {tableRows.map((row, index) => {
                const rank = index + 1;
                const rankClassName = RANK_STYLE_BY_PLACE[rank] ?? "text-sm font-semibold text-zinc-500";
                const ratingTier = getRatingTier(row.rating, mmrConfig);
                const lastPlayedTime = row.lastPlayedAt ? new Date(row.lastPlayedAt).getTime() : null;
                const recentlyActive = lastPlayedTime !== null && lastPlayedTime >= lastPlayedCutoff;
                const onHotStreak = row.currentWinStreak >= streakThreshold && recentlyActive;
                return (
                  <tr key={row.id} className="hover:bg-zinc-50">
                    <td className="px-3 py-3 text-center">
                      <span className={`inline-block leading-none ${rankClassName}`}>{rank}</span>
                    </td>
                    <td className="px-3 py-3 text-base text-zinc-900">
                      <div className="flex flex-col">
                        <Link
                          href={`/players/stats?player=${row.id}`}
                          className="group inline-flex items-center font-semibold"
                        >
                          <span className="underline-offset-4 group-hover:underline group-focus-visible:underline">
                            {row.name}
                          </span>
                          {previousSeasonWinnerId === row.id ? (
                            <span
                              className="ml-2 inline-flex items-center text-amber-500"
                              title={`Season ${previousSeason?.id ?? ""} winner`}
                            >
                              <FaAward className="h-4 w-4" aria-hidden="true" />
                              <span className="sr-only">Won previous season</span>
                            </span>
                          ) : null}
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
                      </div>
                    </td>
                    <td className="px-3 py-3 font-semibold text-zinc-900">
                      <span className="flex items-center gap-2" title={`${ratingTier.label} tier`}>
                        <span
                          className={`h-3 w-3 rounded-full ${ratingTier.dotClassName}`}
                          aria-hidden="true"
                        />
                        <span className="sr-only">{ratingTier.label} tier</span>
                        {Math.round(row.rating)}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span className="font-semibold text-zinc-700">
                        {percentageFormatter.format(row.winRate)}
                      </span>
                    </td>
                    {leaderboardTotalsVisible ? (
                      <>
                        <td className="px-3 py-3">
                          <Link
                            href={`/players/stats?player=${row.id}&sort=games`}
                            className="font-semibold text-zinc-700 underline-offset-4 hover:text-zinc-900 hover:underline"
                            aria-label={`View ${row.name}'s head-to-head ledger sorted by games played`}
                          >
                            {row.played}
                          </Link>
                        </td>
                        <td className="px-3 py-3">
                          <Link
                            href={`/players/stats?player=${row.id}&sort=wins`}
                            className="font-semibold text-emerald-600 underline-offset-4 hover:text-emerald-700 hover:underline"
                            aria-label={`View ${row.name}'s head-to-head ledger sorted by wins`}
                          >
                            {row.wins}
                          </Link>
                        </td>
                        <td className="px-3 py-3">
                          <Link
                            href={`/players/stats?player=${row.id}&sort=losses`}
                            className="font-semibold text-rose-600 underline-offset-4 hover:text-rose-700 hover:underline"
                            aria-label={`View ${row.name}'s head-to-head ledger sorted by losses`}
                          >
                            {row.losses}
                          </Link>
                        </td>
                      </>
                    ) : null}
                  </tr>
                );
              })}
              {tableRows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-sm text-zinc-500">
                    No players or matches found. Add a match to populate the leaderboard.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>

      <MatchRecordModal
        isOpen={isMatchRecordOpen}
        onOpenChange={setIsMatchRecordOpen}
        players={players}
        mmrConfig={mmrConfig}
      />
    </PageWrapper>
  );
}
