import { rankByRating } from "./leaderboardRanks";
import { listedPlayers } from "./listedPlayers";
import type { Match, MmrConfig, Player } from "./types";

/** One player's line on the Leaderboard. */
export type LeaderboardRowData = {
  id: number;
  name: string;
  /** Rank over every player with a match, whatever the display settings hide. */
  rank: number;
  played: number;
  wins: number;
  losses: number;
  rating: number;
  uniqueOpponents: number;
  winRate: number;
  currentWinStreak: number;
  lastPlayedAt: string | null;
  tournamentWinner: boolean;
  /** ELO change over the last 7 days. */
  eloDelta7d: number;
  /** ELO change in the player's latest match (#410); absent where it wasn't worked out. */
  lastMatchDelta?: number;
  /** Last five results, oldest first. */
  recentForm: boolean[];
  /** On the combined Leaderboard (#333): the player's league. Absent on a league's own. */
  league?: { id: string; name: string };
};

/** A league on the combined Leaderboard, with its active season's settings (null: the defaults). */
export type CombinedLeague = { id: string; name: string; mmrConfig: MmrConfig | null };

/** A row's key: player ids are per league, so the combined Leaderboard adds the league's. */
export const leaderboardRowKey = (row: Pick<LeaderboardRowData, "id" | "league">): string =>
  row.league ? `${row.league.id}/${row.id}` : String(row.id);

type LeaderboardInput = {
  players: Player[];
  /** The season's matches. */
  matches: Match[];
  ratingByPlayer: Map<number, number>;
  /** Ratings from the matches before the 7-day window. */
  ratingWeekAgoByPlayer: Map<number, number>;
  /** Each player's ELO change in their latest match (lastMatchDeltas). */
  lastDeltaByPlayer?: Map<number, number>;
  initialRating: number;
  tournamentWinnerId: number | null;
};

type Tally = {
  played: number;
  wins: number;
  opponents: Set<number>;
  streak: number;
  lastPlayedAt: string | null;
  form: boolean[];
};

function tallyMatches(players: Player[], matches: Match[]): Map<number, Tally> {
  const tallies = new Map<number, Tally>(
    players.map((p) => [p.id, { played: 0, wins: 0, opponents: new Set(), streak: 0, lastPlayedAt: null, form: [] }]),
  );
  const oldestFirst = [...matches].sort(
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
  );
  for (const match of oldestFirst) {
    const [one, two] = match.playerIds;
    for (const [id, opponent] of [
      [one, two],
      [two, one],
    ]) {
      const tally = tallies.get(id);
      if (!tally) continue;
      const won = match.winnerId === id;
      tally.played += 1;
      tally.opponents.add(opponent);
      if (won) tally.wins += 1;
      tally.streak = won ? tally.streak + 1 : 0;
      if (match.recordedAt) tally.lastPlayedAt = match.recordedAt;
      tally.form = [...tally.form, won].slice(-5);
    }
  }
  return tallies;
}

/**
 * Every player with a match this season, ranked by ELO. Hidden players (their
 * account left the league, #332) are left off and the rest ranked without them;
 * their matches still count in their opponents' records, and the ratings come in
 * computed from every player, so nobody's ELO changes.
 */
export function buildLeaderboardRows(input: LeaderboardInput): LeaderboardRowData[] {
  const tallies = tallyMatches(input.players, input.matches);
  const rows = listedPlayers(input.players).flatMap((player) => {
    const tally = tallies.get(player.id);
    if (!tally || tally.played === 0) return [];
    const rating = input.ratingByPlayer.get(player.id) ?? input.initialRating;
    const ratingWeekAgo = input.ratingWeekAgoByPlayer.get(player.id) ?? input.initialRating;
    return [
      {
        id: player.id,
        name: player.name,
        played: tally.played,
        wins: tally.wins,
        losses: tally.played - tally.wins,
        rating,
        uniqueOpponents: tally.opponents.size,
        winRate: tally.wins / tally.played,
        currentWinStreak: tally.streak,
        lastPlayedAt: tally.lastPlayedAt,
        tournamentWinner: player.id === input.tournamentWinnerId,
        eloDelta7d: Math.round(rating - ratingWeekAgo),
        lastMatchDelta: input.lastDeltaByPlayer?.get(player.id),
        recentForm: tally.form,
      },
    ];
  });
  return rankByRating(rows);
}

export type LeaderboardFilters = { hideInactive: boolean; hidePlacement: boolean };

/** Still in placement: fewer than 10 matches and fewer than 5 different opponents. */
export const isInPlacement = (row: Pick<LeaderboardRowData, "played" | "uniqueOpponents">): boolean =>
  row.played < 10 && row.uniqueOpponents < 5;

const isInactive = (row: LeaderboardRowData, cutoff: number): boolean => {
  const last = row.lastPlayedAt ? new Date(row.lastPlayedAt).getTime() : Number.NaN;
  return Number.isNaN(last) || last < cutoff;
};

/**
 * Applies the display settings. Rows keep their rank, so hiding players leaves
 * gaps (1, 4, 7) rather than renumbering the rest.
 */
export function filterLeaderboard(
  rows: LeaderboardRowData[],
  filters: LeaderboardFilters,
  options: { placementRulesActive: boolean; lastPlayedCutoff: number },
): { rows: LeaderboardRowData[]; hiddenCount: number } {
  const hidePlacement = options.placementRulesActive && filters.hidePlacement;
  const shown = rows.filter(
    (row) =>
      !(hidePlacement && isInPlacement(row)) && !(filters.hideInactive && isInactive(row, options.lastPlayedCutoff)),
  );
  return { rows: shown, hiddenCount: rows.length - shown.length };
}
