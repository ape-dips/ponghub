import type { Metadata } from "next";
import Link from "next/link";
import { FaAward, FaFireFlameSimple, FaTrophy } from "react-icons/fa6";
import { API_BASE_URL, LEADERBOARD_STREAK_THRESHOLD_DEFAULT } from "@/lib/config";
import { calculateEloRatings, INITIAL_RATING } from "@/lib/elo";
import type { MatchRecord, MmrConfig, Player, Season } from "@/lib/types";
import { getNumericConfig, isFeatureEnabled } from "@/lib/featureToggles";
import { getRatingTier } from "@/lib/ratingTiers";
import HideInactiveSwitch from "../components/HideInactiveSwitch";
import HidePlacementSwitch from "../components/HidePlacementSwitch";

type PlayerStats = {
  played: number;
  wins: number;
  opponents: Set<number>;
};

export const metadata: Metadata = {
  title: "Leaderboard | Ponghub",
};

const INACTIVE_TIMER = 1209600; // seconds (14 days)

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

const formatSeasonCountdown = (endDate: string | null) => {
  if (!endDate) {
    return null;
  }

  const endTime = new Date(endDate).getTime();
  if (!Number.isFinite(endTime)) {
    return null;
  }

  const now = Date.now();
  const remainingMs = endTime - now;
  if (remainingMs <= 0) {
    return "Season complete";
  }

  const totalMinutes = Math.floor(remainingMs / (60 * 1000));
  const totalHours = Math.floor(totalMinutes / 60);
  const totalDays = Math.floor(totalHours / 24);

  if (totalDays > 2) {
    return `${totalDays} days left`;
  }

  if (totalHours > 4) {
    return `${totalHours} hours left`;
  }

  const hours = Math.max(totalHours, 0);
  const minutes = Math.max(totalMinutes - hours * 60, 0);
  return `${hours}:${String(minutes).padStart(2, "0")} left`;
};

async function getPlayers(): Promise<Player[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/players`, {
      cache: "no-store",
    });

    if (!response.ok) {
      return [];
    }

    return response.json();
  } catch {
    return [];
  }
}

async function getMatches(): Promise<MatchRecord[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/matches`, {
      cache: "no-store",
    });

    if (!response.ok) {
      return [];
    }

    return response.json();
  } catch {
    return [];
  }
}

async function getCurrentSeason(): Promise<Season | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/seasons/current`, {
      cache: "no-store",
    });

    if (!response.ok) {
      return null;
    }

    return response.json();
  } catch {
    return null;
  }
}

async function getSeasons(): Promise<Season[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/seasons`, {
      cache: "no-store",
    });

    if (!response.ok) {
      return [];
    }

    return response.json();
  } catch {
    return [];
  }
}

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [players, matches, season, seasons] = await Promise.all([
    getPlayers(),
    getMatches(),
    getCurrentSeason(),
    getSeasons(),
  ]);
  const placementRulesActive = isFeatureEnabled("placementRules");
  const leaderboardTotalsVisible = isFeatureEnabled("leaderboardMatchTotals");
  const streakThreshold = getNumericConfig(
    process.env.NEXT_PUBLIC_LEADERBOARD_STREAK_THRESHOLD ??
      process.env.NEXT_PUBLIC_STANDINGS_STREAK_THRESHOLD,
    LEADERBOARD_STREAK_THRESHOLD_DEFAULT,
  );

  const resolvedSearchParams = (await searchParams) ?? {};
  const hideInactiveParam = resolvedSearchParams.hideInactive;
  const hideInactive = hideInactiveParam === undefined
    ? true
    : Array.isArray(hideInactiveParam)
      ? hideInactiveParam.includes("true")
      : hideInactiveParam === "true";

  const hidePlacementParam = resolvedSearchParams.hidePlacement;
  const hidePlacement = hidePlacementParam === undefined
    ? true
    : Array.isArray(hidePlacementParam)
      ? hidePlacementParam.includes("true")
      : hidePlacementParam === "true";
  const lastPlayedCutoff = new Date().getTime() - INACTIVE_TIMER * 1000;

  const statsByPlayer = new Map<number, PlayerStats>();
  const currentWinStreakByPlayer = new Map<number, number>();
  const lastPlayedAtByPlayer = new Map<number, string>();

  for (const player of players) {
    statsByPlayer.set(player.id, { played: 0, wins: 0, opponents: new Set<number>() });
    currentWinStreakByPlayer.set(player.id, 0);
  }

  const matchesByPlayedAtAsc = [...matches].sort(
    (a, b) => new Date(a.played_at).getTime() - new Date(b.played_at).getTime(),
  );

  for (const match of matchesByPlayedAtAsc) {
    const [playerOneId, playerTwoId] = match.players;

    const playerOneStats = statsByPlayer.get(playerOneId);
    const playerTwoStats = statsByPlayer.get(playerTwoId);

    if (playerOneStats) {
      playerOneStats.played += 1;
      playerOneStats.opponents.add(playerTwoId);
      if (match.winner === playerOneId) {
        playerOneStats.wins += 1;
      }
    }

    if (playerTwoStats) {
      playerTwoStats.played += 1;
      playerTwoStats.opponents.add(playerOneId);
      if (match.winner === playerTwoId) {
        playerTwoStats.wins += 1;
      }
    }

    const winnerId = match.winner;
    for (const playerId of match.players) {
      const previousStreak = currentWinStreakByPlayer.get(playerId) ?? 0;
      if (playerId === winnerId) {
        currentWinStreakByPlayer.set(playerId, previousStreak + 1);
      } else {
        currentWinStreakByPlayer.set(playerId, 0);
      }

      if (typeof match.played_at === "string" && match.played_at) {
        lastPlayedAtByPlayer.set(playerId, match.played_at);
      }
    }
  }

  const mmrConfig: MmrConfig | undefined = season?.mmr;
  const initialRating = mmrConfig?.initialRating ?? INITIAL_RATING;
  const ratingByPlayer = calculateEloRatings(players, matches, mmrConfig);
  const seasonCountdown = formatSeasonCountdown(season?.endDate ?? null);

  const currentSeasonId = season?.id ?? null;
  const previousSeason = currentSeasonId
    ? seasons
      .filter((entry) => Number.isFinite(entry.id) && entry.id < currentSeasonId)
      .sort((a, b) => b.id - a.id)[0]
    : null;
  const previousSeasonWinnerId = previousSeason?.seasonWinnerId ?? null;

  const tableRows = players
    .map((player) => {
      const stats =
        statsByPlayer.get(player.id) ?? {
          played: 0,
          wins: 0,
          opponents: new Set<number>(),
        };
      const losses = Math.max(stats.played - stats.wins, 0);
      const rating = ratingByPlayer.get(player.id) ?? initialRating;
      const uniqueOpponents = stats.opponents.size;
      const winRate = stats.played > 0 ? stats.wins / stats.played : 0;
      const currentWinStreak = currentWinStreakByPlayer.get(player.id) ?? 0;
      const lastPlayedAt = lastPlayedAtByPlayer.get(player.id) ?? null;
      return {
        id: player.id,
        name: player.name,
        played: stats.played,
        wins: stats.wins,
        losses,
        rating,
        uniqueOpponents,
        winRate,
        currentWinStreak,
        lastPlayedAt,
        tournamentWinner: Boolean(player.tournamentWinner),
      };
    })
    .filter((row) => {
      const passesPlacement = !(row.played < 10 && row.uniqueOpponents < 5);
      const shouldEnforcePlacement = placementRulesActive && hidePlacement;

      if (shouldEnforcePlacement && !passesPlacement) {
        return false;
      }

      if (hideInactive) {
        const lastPlayedTime = row.lastPlayedAt ? new Date(row.lastPlayedAt).getTime() : null;
        if (lastPlayedTime === null || Number.isNaN(lastPlayedTime) || lastPlayedTime < lastPlayedCutoff) {
          return false;
        }
      }

      return true;
    })
    .sort((a, b) => {
      if (b.rating !== a.rating) {
        return b.rating - a.rating;
      }
      return a.name.localeCompare(b.name);
    });

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-6 py-16">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
              Leaderboard
            </p>
            <h1 className="text-3xl font-semibold text-zinc-900 sm:text-4xl">
              Match performance snapshot
            </h1>
            <p className="text-sm text-zinc-600">
              Player ratings start at {initialRating} and adjust using an ELO system as matches are logged.
            </p>
            {seasonCountdown ? (
              <p className="text-sm text-zinc-500">
                {seasonCountdown}
              </p>
            ) : null}
          </div>
        </header>
        <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-4 text-sm text-zinc-700 sm:flex-nowrap sm:justify-between">
              <Link
                href="/"
                className="inline-flex w-full items-center justify-center rounded-2xl bg-zinc-900 px-6 py-4 text-base font-semibold text-white shadow-sm transition hover:bg-zinc-700 sm:w-auto"
              >
                Record a match
              </Link>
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
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-200">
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
                                title={`won season ${previousSeason?.id ?? ""}`}
                              >
                                <FaAward className="h-4 w-4" aria-hidden="true" />
                                <span className="sr-only">Won previous season</span>
                              </span>
                            ) : null}
                            {row.tournamentWinner ? (
                              <span
                                className="ml-2 inline-flex items-center text-amber-500"
                                title="tournament winner"
                              >
                                <FaTrophy className="h-4 w-4" aria-hidden="true" />
                                <span className="sr-only">Tournament winner</span>
                              </span>
                            ) : null}
                            {onHotStreak ? (
                              <span
                                className="ml-2 inline-flex items-center text-orange-500 dark:text-orange-400"
                                title={`${row.currentWinStreak} matches streak`}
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
        </section>
      </main>
    </div>
  );
}
