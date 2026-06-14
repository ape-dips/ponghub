import type { Metadata } from "next";
import { INACTIVE_THRESHOLD_DAYS, LEADERBOARD_STREAK_THRESHOLD_DEFAULT } from "@/lib/config";
import { cookies } from "next/headers";
import { getServices } from "@/lib/server/services/factory";
import { calculateEloRatings, INITIAL_RATING } from "@/lib/elo";
import type { MmrConfig } from "@/lib/types";
import { getNumericConfig, isFeatureEnabled } from "@/lib/featureToggles";
import { formatSeasonCountdown } from "@/lib/formatters";
import LeaderboardClient from "@/components/leaderboard/LeaderboardClient";
import ActivityFeed from "@/components/ActivityFeed";
import SeasonRecapBanner from "@/components/SeasonRecap";
import { computeSeasonRecap } from "@/lib/seasonRecap";

type PlayerStats = {
  played: number;
  wins: number;
  opponents: Set<number>;
};

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Leaderboard | Ponghub",
};

const INACTIVE_TIMER = INACTIVE_THRESHOLD_DAYS * 86400;

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { playerService, matchService, seasonsService, tournamentService } =
    await getServices();
  const [players, matches, season, seasons, tournaments] = await Promise.all([
    playerService.listPlayers(),
    matchService.listMatches(),
    seasonsService.getActiveSeason(),
    seasonsService.listSeasons(),
    tournamentService.listTournaments(),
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
  const cookieStore = await cookies();

  const hideInactiveParam = resolvedSearchParams.hideInactive;
  const hideInactive = hideInactiveParam !== undefined
    ? (Array.isArray(hideInactiveParam) ? hideInactiveParam.includes("true") : hideInactiveParam === "true")
    : (cookieStore.get("hideInactive")?.value ?? "false") === "true";

  const hidePlacementParam = resolvedSearchParams.hidePlacement;
  const hidePlacement = hidePlacementParam !== undefined
    ? (Array.isArray(hidePlacementParam) ? hidePlacementParam.includes("true") : hidePlacementParam === "true")
    : (cookieStore.get("hidePlacement")?.value ?? "false") === "true";
  const lastPlayedCutoff = new Date().getTime() - INACTIVE_TIMER * 1000;

  const statsByPlayer = new Map<number, PlayerStats>();
  const currentWinStreakByPlayer = new Map<number, number>();
  const lastPlayedAtByPlayer = new Map<number, string>();

  for (const player of players) {
    statsByPlayer.set(player.id, { played: 0, wins: 0, opponents: new Set<number>() });
    currentWinStreakByPlayer.set(player.id, 0);
  }

  const matchesByPlayedAtAsc = [...matches].sort(
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
  );

  // Matches older than 7 days — used later to compute ELO delta
  const sevenDaysAgo = new Date().getTime() - 7 * 24 * 60 * 60 * 1000;
  const matchesBeforeWeek = matchesByPlayedAtAsc.filter(
    (m) => new Date(m.recordedAt).getTime() < sevenDaysAgo,
  );

  // Recent form: last 5 match outcomes per player, oldest first
  const recentFormByPlayer = new Map<number, boolean[]>();
  for (const player of players) {
    recentFormByPlayer.set(player.id, []);
  }
  for (let i = matchesByPlayedAtAsc.length - 1; i >= 0; i--) {
    const match = matchesByPlayedAtAsc[i];
    for (const playerId of match.playerIds) {
      const form = recentFormByPlayer.get(playerId);
      if (form && form.length < 5) {
        form.push(match.winnerId === playerId);
      }
    }
  }
  for (const [id, form] of recentFormByPlayer) {
    recentFormByPlayer.set(id, [...form].reverse());
  }

  for (const match of matchesByPlayedAtAsc) {
    const [playerOneId, playerTwoId] = match.playerIds;

    const playerOneStats = statsByPlayer.get(playerOneId);
    const playerTwoStats = statsByPlayer.get(playerTwoId);

    if (playerOneStats) {
      playerOneStats.played += 1;
      playerOneStats.opponents.add(playerTwoId);
      if (match.winnerId === playerOneId) {
        playerOneStats.wins += 1;
      }
    }

    if (playerTwoStats) {
      playerTwoStats.played += 1;
      playerTwoStats.opponents.add(playerOneId);
      if (match.winnerId === playerTwoId) {
        playerTwoStats.wins += 1;
      }
    }

    const winnerId = match.winnerId;
    for (const playerId of match.playerIds) {
      const previousStreak = currentWinStreakByPlayer.get(playerId) ?? 0;
      if (playerId === winnerId) {
        currentWinStreakByPlayer.set(playerId, previousStreak + 1);
      } else {
        currentWinStreakByPlayer.set(playerId, 0);
      }

      if (match.recordedAt) {
        lastPlayedAtByPlayer.set(playerId, match.recordedAt);
      }
    }
  }

  const mmrConfig: MmrConfig | undefined = season?.mmr;
  const initialRating = mmrConfig?.initialRating ?? INITIAL_RATING;
  const ratingWeekAgoByPlayer = calculateEloRatings(players, matchesBeforeWeek, mmrConfig);
  const currentSeasonIdStr = String(season?.id ?? 1);
  const storedEloComplete = players.every(
    (p) => typeof p.seasons?.[currentSeasonIdStr]?.finalElo === "number",
  );
  const ratingByPlayer = storedEloComplete
    ? new Map(players.map((p) => [p.id, p.seasons![currentSeasonIdStr]!.finalElo as number]))
    : calculateEloRatings(players, matches, mmrConfig);
  const seasonCountdown = formatSeasonCountdown(season?.endDate ?? null);

  const currentSeasonId = season?.id ?? null;
  const pastSeasons = currentSeasonId
    ? seasons.filter((entry) => Number.isFinite(entry.id) && entry.id < currentSeasonId)
    : [];
  const seasonWinsByPlayerId: Record<number, number[]> = {};
  for (const s of pastSeasons) {
    if (s.seasonWinnerId != null) {
      if (!seasonWinsByPlayerId[s.seasonWinnerId]) {
        seasonWinsByPlayerId[s.seasonWinnerId] = [];
      }
      seasonWinsByPlayerId[s.seasonWinnerId].push(s.id);
    }
  }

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
      const ratingWeekAgo = ratingWeekAgoByPlayer.get(player.id) ?? initialRating;
      const eloDelta7d = Math.round(rating - ratingWeekAgo);
      const recentForm = recentFormByPlayer.get(player.id) ?? [];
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
        eloDelta7d,
        recentForm,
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

  // Build week-ago rank map
  const allPlayersWeekAgo = players.map((p) => ({
    id: p.id,
    weekAgoRating: ratingWeekAgoByPlayer.get(p.id) ?? initialRating,
  })).sort((a, b) => b.weekAgoRating - a.weekAgoRating);
  const weekAgoRankByPlayer = new Map(allPlayersWeekAgo.map((p, i) => [p.id, i + 1]));

  // Add rankDelta to each row (positive = moved up, negative = moved down)
  const tableRowsWithRank = tableRows.map((row, index) => {
    const currentRank = index + 1;
    const weekAgoRank = weekAgoRankByPlayer.get(row.id) ?? currentRank;
    return { ...row, rankDelta: weekAgoRank - currentRank };
  });

  const last10Matches = [...matches]
    .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime())
    .slice(0, 10);

  const playerNames: Record<number, string> = {};
  for (const player of players) {
    playerNames[player.id] = player.name;
  }

  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setUTCDate(now.getUTCDate() - now.getUTCDay());
  weekStart.setUTCHours(0, 0, 0, 0);
  const seasonRecap = computeSeasonRecap(players, matches, weekStart.toISOString(), mmrConfig);

  return (
    <LeaderboardClient
      players={players}
      tableRows={tableRowsWithRank}
      seasonCountdown={seasonCountdown}
      leaderboardTotalsVisible={leaderboardTotalsVisible}
      placementRulesActive={placementRulesActive}
      streakThreshold={streakThreshold}
      mmrConfig={mmrConfig}
      lastPlayedCutoff={lastPlayedCutoff}
      seasonWinsByPlayerId={seasonWinsByPlayerId}
      topContent={
        <SeasonRecapBanner
          recap={seasonRecap}
          seasonName={season?.name ?? null}
          seasonNumber={season?.id ?? 1}
          title="This week"
        />
      }
      bottomContent={<ActivityFeed matches={last10Matches} playerNames={playerNames} />}
    />
  );
}
