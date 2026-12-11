import { calculateEloRatings } from "./elo";
import { rankByRating } from "./leaderboardRanks";
import type { Match, MmrConfig, Player } from "./types";

/** A rank move. `fromRank` is null for a player who hadn't played before the window. */
export type RankMove = { name: string; delta: number; fromRank: number | null; toRank: number };

export type SeasonRecap = {
  biggestClimber: RankMove | null;
  biggestFaller: RankMove | null;
  mostActive: { name: string; matchCount: number } | null;
  biggestUpset: { winnerName: string; loserName: string; score: string } | null;
};

/**
 * Ranks the way the Leaderboard does: only players with a match in `matches`,
 * in the table's order, with shared ranks for equal ELOs.
 */
function rankPlayers(ratingMap: Map<number, number>, players: Player[], matches: Match[]): Map<number, number> {
  const played = new Set(matches.flatMap((m) => m.playerIds));
  const ranked = rankByRating(
    players
      .filter((p) => played.has(p.id))
      .map((p) => ({ id: p.id, name: p.name, rating: ratingMap.get(p.id) ?? 0 })),
  );
  return new Map(ranked.map((p) => [p.id, p.rank]));
}

function computeRunningEloStep(
  runningRatings: Map<number, number>,
  match: Match,
  initialRating: number,
  baseK: number,
): void {
  const [p1id, p2id] = match.playerIds;
  const r1 = runningRatings.get(p1id) ?? initialRating;
  const r2 = runningRatings.get(p2id) ?? initialRating;

  const expectedOne = 1 / (1 + 10 ** ((r2 - r1) / 400));
  const expectedTwo = 1 - expectedOne;
  const p1Score = match.winnerId === p1id ? 1 : 0;
  const p2Score = 1 - p1Score;

  runningRatings.set(p1id, r1 + baseK * (p1Score - expectedOne));
  runningRatings.set(p2id, r2 + baseK * (p2Score - expectedTwo));
}

export function computeSeasonRecap(
  players: Player[],
  matches: Match[],
  seasonStartDate: string | null,
  mmrConfig?: MmrConfig,
): SeasonRecap {
  if (players.length === 0 || matches.length === 0) {
    return { biggestClimber: null, biggestFaller: null, mostActive: null, biggestUpset: null };
  }

  const initialRating = mmrConfig?.initialRating ?? 400;
  const baseK = mmrConfig?.baseCoefficient ?? 64;

  const sortedMatches = [...matches].sort(
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
  );

  // Compute ELO ratings before season start and overall current
  const startTime = seasonStartDate ? new Date(seasonStartDate).getTime() : null;
  const before = (m: Match) => startTime !== null && new Date(m.recordedAt).getTime() < startTime;
  const matchesBeforeSeason = sortedMatches.filter(before);
  const matchesInSeason = sortedMatches.filter((m) => !before(m));

  const ratingsBefore = calculateEloRatings(players, matchesBeforeSeason, mmrConfig);
  const ratingsCurrent = calculateEloRatings(players, sortedMatches, mmrConfig);

  const ranksBefore = rankPlayers(ratingsBefore, players, matchesBeforeSeason);
  const ranksCurrent = rankPlayers(ratingsCurrent, players, sortedMatches);

  // ELO deltas per player
  const deltas = players.map((p) => {
    const before = ratingsBefore.get(p.id) ?? initialRating;
    const current = ratingsCurrent.get(p.id) ?? initialRating;
    return {
      id: p.id,
      name: p.name,
      delta: current - before,
      fromRank: ranksBefore.get(p.id) ?? null,
      toRank: ranksCurrent.get(p.id) ?? players.length,
    };
  });

  const climbers = deltas.filter((d) => d.delta > 0).sort((a, b) => b.delta - a.delta);
  const fallers = deltas.filter((d) => d.delta < 0).sort((a, b) => a.delta - b.delta);

  const biggestClimber =
    climbers.length > 0
      ? {
          name: climbers[0].name,
          delta: Math.round(climbers[0].delta),
          fromRank: climbers[0].fromRank,
          toRank: climbers[0].toRank,
        }
      : null;

  const biggestFaller =
    fallers.length > 0
      ? {
          name: fallers[0].name,
          delta: Math.round(fallers[0].delta),
          fromRank: fallers[0].fromRank,
          toRank: fallers[0].toRank,
        }
      : null;

  // Most active player (by match count in season)
  const matchCountById = new Map<number, number>();
  for (const m of matchesInSeason) {
    for (const pid of m.playerIds) {
      matchCountById.set(pid, (matchCountById.get(pid) ?? 0) + 1);
    }
  }

  let mostActive: SeasonRecap["mostActive"] = null;
  for (const [pid, count] of matchCountById) {
    if (!mostActive || count > mostActive.matchCount) {
      const player = players.find((p) => p.id === pid);
      if (player) {
        mostActive = { name: player.name, matchCount: count };
      }
    }
  }

  // Biggest upset: find the match in-season where the winner had the most ELO BELOW the loser
  // Build running ELO state initialized from pre-season ratings
  const playerIndex = new Map(players.map((p) => [p.id, p]));
  const runningRatings = new Map<number, number>();
  for (const p of players) {
    runningRatings.set(p.id, ratingsBefore.get(p.id) ?? initialRating);
  }

  let biggestUpset: SeasonRecap["biggestUpset"] = null;
  let biggestUpsetDiff = -Infinity;

  for (const m of matchesInSeason) {
    const [p1id, p2id] = m.playerIds;
    if (p1id === undefined || p2id === undefined) continue;

    const winnerId = m.winnerId;
    const loserId = m.playerIds.find((id) => id !== winnerId);
    if (loserId === undefined) continue;

    const winnerRating = runningRatings.get(winnerId) ?? initialRating;
    const loserRating = runningRatings.get(loserId) ?? initialRating;
    const upsetDiff = loserRating - winnerRating;

    if (upsetDiff > biggestUpsetDiff) {
      biggestUpsetDiff = upsetDiff;
      const winner = playerIndex.get(winnerId);
      const loser = playerIndex.get(loserId);
      if (winner && loser) {
        const winnerIndex = m.playerIds.indexOf(winnerId);
        const loserIndex = m.playerIds.indexOf(loserId);
        const winnerScore = m.scores[winnerIndex] ?? 0;
        const loserScore = m.scores[loserIndex] ?? 0;
        biggestUpset = {
          winnerName: winner.name,
          loserName: loser.name,
          score: `${winnerScore}–${loserScore}`,
        };
      }
    }

    // Advance running ELO state
    computeRunningEloStep(runningRatings, m, initialRating, baseK);
  }

  return { biggestClimber, biggestFaller, mostActive, biggestUpset };
}
