import { calculateEloRatings, INITIAL_RATING } from "./elo";
import { buildLeaderboardRows, type LeaderboardRowData } from "./leaderboardRows";
import { lastMatchDeltas } from "./leaderboardYou";
import type { Match, MmrConfig, Player, Season, Tournament } from "./types";

const DAY_MS = 86_400_000;

/** Where the 7-day window starts: the 7-day column and the "Last 7 days" recap both use it. */
export const weekAgo = (now: number): number => now - 7 * DAY_MS;

type LeagueData = {
  players: Player[];
  /** The active season's matches. */
  matches: Match[];
  season: Season | null | undefined;
  tournaments: Tournament[];
  now: number;
};

/**
 * One league's Leaderboard: every player with a match in its active season,
 * ranked by the ELO of that season. The league Leaderboard and the combined one
 * (#333) both build their rows here, so a player reads the same in both.
 */
export function leagueLeaderboard({ players, matches, season, tournaments, now }: LeagueData): {
  rows: LeaderboardRowData[];
  mmrConfig: MmrConfig | undefined;
} {
  const latestTournamentWinnerId =
    tournaments
      .filter((t) => t.status === "completed" && t.winnerId !== undefined)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0]?.winnerId ?? null;

  const windowStartMs = weekAgo(now);
  const matchesBeforeWindow = matches.filter((m) => new Date(m.recordedAt).getTime() < windowStartMs);

  const mmrConfig: MmrConfig | undefined = season?.mmr;
  const initialRating = mmrConfig?.initialRating ?? INITIAL_RATING;
  const currentSeasonIdStr = String(season?.id ?? 1);
  const storedEloComplete = players.every((p) => typeof p.seasons?.[currentSeasonIdStr]?.finalElo === "number");
  const replay = calculateEloRatings(players, matches, mmrConfig, true);
  const ratingByPlayer = storedEloComplete
    ? new Map(players.map((p) => [p.id, p.seasons![currentSeasonIdStr]!.finalElo as number]))
    : replay.ratings;

  const rows = buildLeaderboardRows({
    players,
    matches,
    ratingByPlayer,
    ratingWeekAgoByPlayer: calculateEloRatings(players, matchesBeforeWindow, mmrConfig),
    // The stored ELO is truncated (normalizeEloSnapshot), so the change is too where the rows show it.
    lastDeltaByPlayer: lastMatchDeltas(replay.snapshots, initialRating, storedEloComplete ? Math.trunc : Math.round),
    initialRating,
    tournamentWinnerId: latestTournamentWinnerId,
  });
  return { rows, mmrConfig };
}

/** The seasons before the active one that each player won, by player id. */
export function seasonWinsByPlayer(seasons: Season[], currentSeasonId: number | null): Record<number, number[]> {
  const wins: Record<number, number[]> = {};
  if (!currentSeasonId) return wins;
  for (const s of seasons) {
    if (Number.isFinite(s.id) && s.id < currentSeasonId && s.seasonWinnerId != null) {
      (wins[s.seasonWinnerId] ??= []).push(s.id);
    }
  }
  return wins;
}
