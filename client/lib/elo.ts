import { ELO_BASE_COEFFICIENT } from "./config";
import type { MatchRecord, MmrConfig, Player } from "./types";

export const INITIAL_RATING = 400;
const MIN_MARGIN_FOR_MULTIPLIER = 2;
const MAX_MARGIN_FOR_MULTIPLIER = 11;

const DEFAULT_MMR_CONFIG: MmrConfig = {
  initialRating: INITIAL_RATING,
  baseCoefficient: ELO_BASE_COEFFICIENT,
  minMargin: MIN_MARGIN_FOR_MULTIPLIER,
  maxMargin: MAX_MARGIN_FOR_MULTIPLIER,
};

function resolveMmrConfig(config?: MmrConfig): MmrConfig {
  if (!config) {
    return DEFAULT_MMR_CONFIG;
  }

  return {
    initialRating: Number.isFinite(config.initialRating)
      ? config.initialRating
      : DEFAULT_MMR_CONFIG.initialRating,
    baseCoefficient: Number.isFinite(config.baseCoefficient)
      ? config.baseCoefficient
      : DEFAULT_MMR_CONFIG.baseCoefficient,
    minMargin: Number.isFinite(config.minMargin)
      ? config.minMargin
      : DEFAULT_MMR_CONFIG.minMargin,
    maxMargin: Number.isFinite(config.maxMargin)
      ? config.maxMargin
      : DEFAULT_MMR_CONFIG.maxMargin,
  };
}

export function getMarginMultiplier(scores: [number, number], config?: MmrConfig): number {
  const resolved = resolveMmrConfig(config);
  const scoreOne = typeof scores[0] === "number" ? scores[0] : 0;
  const scoreTwo = typeof scores[1] === "number" ? scores[1] : 0;
  const rawMargin = Math.abs(scoreOne - scoreTwo);

  if (!Number.isFinite(rawMargin) || rawMargin <= 0) {
    return 1;
  }

  const clampedMargin = Math.min(
    Math.max(rawMargin, resolved.minMargin),
    resolved.maxMargin,
  );

  const range = resolved.maxMargin - resolved.minMargin;
  if (range <= 0) {
    return 1;
  }

  const normalized = (clampedMargin - resolved.minMargin) / range;
  // Scale linearly between 1x for close wins and 1.5x for dominant sweeps.
  return 1 + 0.5 * normalized;
}

export function getAdjustedKFactor(scores: [number, number], config?: MmrConfig): number {
  const resolved = resolveMmrConfig(config);
  return resolved.baseCoefficient * getMarginMultiplier(scores, resolved);
}

export function calculateEloRatings(
  players: Player[],
  matches: MatchRecord[],
  config?: MmrConfig,
): Map<number, number> {
  const resolved = resolveMmrConfig(config);
  const ratings = new Map<number, number>();

  for (const player of players) {
    ratings.set(player.id, resolved.initialRating);
  }

  const orderedMatches = [...matches].sort(
    (a, b) => new Date(a.played_at).getTime() - new Date(b.played_at).getTime(),
  );

  for (const match of orderedMatches) {
    const [playerOneId, playerTwoId] = match.players;
    const playerOneRating = ratings.get(playerOneId) ?? resolved.initialRating;
    const playerTwoRating = ratings.get(playerTwoId) ?? resolved.initialRating;

    const expectedOne = 1 / (1 + 10 ** ((playerTwoRating - playerOneRating) / 400));
    const expectedTwo = 1 - expectedOne;

    const playerOneScore = match.winner === playerOneId ? 1 : 0;
    const playerTwoScore = 1 - playerOneScore;

    const adjustedK = getAdjustedKFactor(match.scores, resolved);

    ratings.set(playerOneId, playerOneRating + adjustedK * (playerOneScore - expectedOne));
    ratings.set(playerTwoId, playerTwoRating + adjustedK * (playerTwoScore - expectedTwo));
  }

  return ratings;
}
