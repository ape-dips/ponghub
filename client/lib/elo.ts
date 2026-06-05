import { DEFAULT_MMR_CONFIG, INITIAL_RATING } from "./config";
import type { Match, MmrConfig, Player } from "./types";

export { INITIAL_RATING };

export type EloRatingSnapshot = {
  matchId: number;
  playerOneId: number;
  playerOneRating: number;
  playerTwoId: number;
  playerTwoRating: number;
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
  matches: Match[],
  config?: MmrConfig,
): Map<number, number>;
export function calculateEloRatings(
  players: Player[],
  matches: Match[],
  config: MmrConfig | undefined,
  includeSnapshots: true,
): { ratings: Map<number, number>; snapshots: EloRatingSnapshot[] };
export function calculateEloRatings(
  players: Player[],
  matches: Match[],
  config?: MmrConfig,
  includeSnapshots?: true,
): Map<number, number> | { ratings: Map<number, number>; snapshots: EloRatingSnapshot[] } {
  const resolved = resolveMmrConfig(config);
  const ratings = new Map<number, number>();

  for (const player of players) {
    ratings.set(player.id, resolved.initialRating);
  }

  const orderedMatches = [...matches].sort(
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
  );

  const snapshots: EloRatingSnapshot[] = [];

  for (const match of orderedMatches) {
    const [playerOneId, playerTwoId] = match.playerIds;
    const playerOneRating = ratings.get(playerOneId) ?? resolved.initialRating;
    const playerTwoRating = ratings.get(playerTwoId) ?? resolved.initialRating;

    const expectedOne = 1 / (1 + 10 ** ((playerTwoRating - playerOneRating) / 400));
    const expectedTwo = 1 - expectedOne;

    const playerOneScore = match.winnerId === playerOneId ? 1 : 0;
    const playerTwoScore = 1 - playerOneScore;

    const adjustedK = getAdjustedKFactor(match.scores, resolved);

    const newPlayerOneRating = playerOneRating + adjustedK * (playerOneScore - expectedOne);
    const newPlayerTwoRating = playerTwoRating + adjustedK * (playerTwoScore - expectedTwo);

    ratings.set(playerOneId, newPlayerOneRating);
    ratings.set(playerTwoId, newPlayerTwoRating);

    if (includeSnapshots) {
      snapshots.push({
        matchId: match.id,
        playerOneId,
        playerOneRating: newPlayerOneRating,
        playerTwoId,
        playerTwoRating: newPlayerTwoRating,
      });
    }
  }

  if (includeSnapshots) {
    return { ratings, snapshots };
  }

  return ratings;
}
