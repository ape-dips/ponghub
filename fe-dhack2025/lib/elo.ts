import { ELO_BASE_COEFFICIENT } from "./config";
import type { MatchRecord, Player } from "./types";

export const INITIAL_RATING = 400;
const MIN_MARGIN_FOR_MULTIPLIER = 2;
const MAX_MARGIN_FOR_MULTIPLIER = 11;

export function getMarginMultiplier(scores: [number, number]): number {
  const scoreOne = typeof scores[0] === "number" ? scores[0] : 0;
  const scoreTwo = typeof scores[1] === "number" ? scores[1] : 0;
  const rawMargin = Math.abs(scoreOne - scoreTwo);

  if (!Number.isFinite(rawMargin) || rawMargin <= 0) {
    return 1;
  }

  const clampedMargin = Math.min(
    Math.max(rawMargin, MIN_MARGIN_FOR_MULTIPLIER),
    MAX_MARGIN_FOR_MULTIPLIER,
  );

  const range = MAX_MARGIN_FOR_MULTIPLIER - MIN_MARGIN_FOR_MULTIPLIER;
  if (range <= 0) {
    return 1;
  }

  const normalized = (clampedMargin - MIN_MARGIN_FOR_MULTIPLIER) / range;
  // Scale linearly between 1x for close wins and 1.5x for dominant sweeps.
  return 1 + 0.5 * normalized;
}

export function getAdjustedKFactor(scores: [number, number]): number {
  return ELO_BASE_COEFFICIENT * getMarginMultiplier(scores);
}

export function calculateEloRatings(players: Player[], matches: MatchRecord[]): Map<number, number> {
  const ratings = new Map<number, number>();

  for (const player of players) {
    ratings.set(player.id, INITIAL_RATING);
  }

  const orderedMatches = [...matches].sort(
    (a, b) => new Date(a.played_at).getTime() - new Date(b.played_at).getTime(),
  );

  for (const match of orderedMatches) {
    const [playerOneId, playerTwoId] = match.players;
    const playerOneRating = ratings.get(playerOneId) ?? INITIAL_RATING;
    const playerTwoRating = ratings.get(playerTwoId) ?? INITIAL_RATING;

    const expectedOne = 1 / (1 + 10 ** ((playerTwoRating - playerOneRating) / 400));
    const expectedTwo = 1 - expectedOne;

    const playerOneScore = match.winner === playerOneId ? 1 : 0;
    const playerTwoScore = 1 - playerOneScore;

    const adjustedK = getAdjustedKFactor(match.scores);

    ratings.set(playerOneId, playerOneRating + adjustedK * (playerOneScore - expectedOne));
    ratings.set(playerTwoId, playerTwoRating + adjustedK * (playerTwoScore - expectedTwo));
  }

  return ratings;
}
