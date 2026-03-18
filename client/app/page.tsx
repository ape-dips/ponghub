import type { Metadata } from "next";
import { API_BASE_URL, LEADERBOARD_STREAK_THRESHOLD_DEFAULT, apiFetch } from "@/lib/config";
import { calculateEloRatings, INITIAL_RATING } from "@/lib/elo";
import type { MatchRecord, MmrConfig, Player, Season, Tournament } from "@/lib/types";
import { getNumericConfig, isFeatureEnabled } from "@/lib/featureToggles";
import LeaderboardClient from "@/components/leaderboard/LeaderboardClient";

type PlayerStats = {
  played: number;
  wins: number;
  opponents: Set<number>;
};

export const metadata: Metadata = {
  title: "Leaderboard | Ponghub",
};

const INACTIVE_TIMER = 1209600; // seconds (14 days)

export const formatSeasonCountdown = (endDate: string | null) => {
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
    const response = await apiFetch(`${API_BASE_URL}/players`, {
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
    const response = await apiFetch(`${API_BASE_URL}/matches`, {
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
    const response = await apiFetch(`${API_BASE_URL}/seasons/current`, {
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

async function getTournaments(): Promise<Tournament[]> {
  try {
    const response = await apiFetch(`${API_BASE_URL}/tournaments`, {
      cache: "no-store",
    });
    if (!response.ok) return [];
    return response.json();
  } catch {
    return [];
  }
}

async function getSeasons(): Promise<Season[]> {
  try {
    const response = await apiFetch(`${API_BASE_URL}/seasons`, {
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
  const [players, matches, season, seasons, tournaments] = await Promise.all([
    getPlayers(),
    getMatches(),
    getCurrentSeason(),
    getSeasons(),
    getTournaments(),
  ]);

  const latestTournamentWinnerId = tournaments
    .filter((t) => t.status === "completed" && t.winnerId !== undefined)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0]
    ?.winnerId ?? null;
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
        tournamentWinner: latestTournamentWinnerId !== null && player.id === latestTournamentWinnerId,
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
    <LeaderboardClient
      players={players}
      tableRows={tableRows}
      seasonCountdown={seasonCountdown}
      leaderboardTotalsVisible={leaderboardTotalsVisible}
      placementRulesActive={placementRulesActive}
      streakThreshold={streakThreshold}
      mmrConfig={mmrConfig}
      lastPlayedCutoff={lastPlayedCutoff}
      previousSeason={previousSeason}
      previousSeasonWinnerId={previousSeasonWinnerId}
    />
  );
}
