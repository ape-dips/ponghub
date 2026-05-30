import { BadRequestError, NotFoundError } from "@/lib/server/errors";
import { validateScores } from "@/features/matches/domain/matchRules";

const parseIso = (isoValue: string): Date => {
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid ISO timestamp");
  }
  return parsed;
};

const parseScoreArray = (scores: unknown): [number, number] => {
  if (!Array.isArray(scores) || scores.length !== 2 || scores.some((value) => !Number.isInteger(Number(value)))) {
    throw new BadRequestError("scores must be provided as a list of exactly two integers");
  }

  const parsedScores = scores.map((value) => Number(value)) as [number, number];
  if (parsedScores.some((value) => value < 0)) {
    throw new BadRequestError("scores cannot be negative");
  }

  if (parsedScores[0] === parsedScores[1]) {
    throw new BadRequestError("Matches cannot end in a tie");
  }

  return parsedScores;
};

export const validateMatchPayload = (
  payload: Record<string, unknown>,
  getPlayer: (id: number) => unknown,
) => {
  const playerOneId = Number(payload.playerOneId);
  const playerTwoId = Number(payload.playerTwoId);
  const scores = payload.scores;

  if (!Number.isInteger(playerOneId) || !Number.isInteger(playerTwoId)) {
    throw new BadRequestError("playerOneId and playerTwoId must be provided as integers");
  }

  if (playerOneId === playerTwoId) {
    throw new BadRequestError("playerOneId and playerTwoId must be different");
  }

  const winnerLookup = Number(payload.winnerId);
  if (!Number.isInteger(winnerLookup)) {
    throw new BadRequestError("winnerId must be provided as an integer");
  }

  if (winnerLookup !== playerOneId && winnerLookup !== playerTwoId) {
    throw new BadRequestError("winnerId must belong to one of the players");
  }

  if (!getPlayer(playerOneId) || !getPlayer(playerTwoId)) {
    throw new NotFoundError("One or both players were not found");
  }

  const parsedScores = parseScoreArray(scores);
  const winnerIndex = winnerLookup === playerOneId ? 0 : 1;
  const winnerScore = parsedScores[winnerIndex];
  const loserScore = parsedScores[1 - winnerIndex];
  const scoreError = validateScores(winnerScore, loserScore);

  if (scoreError) {
    throw new BadRequestError(scoreError);
  }

  return {
    playerOneId,
    playerTwoId,
    winnerLookup,
    scores: parsedScores as [number, number],
  };
};

export const coerceRecordedAt = (payload: Record<string, unknown>, existing?: string | null): string => {
  const hasField =
    "recordedAt" in payload ||
    "recorded_at" in payload ||
    "playedAt" in payload ||
    "played_at" in payload;
  if (!hasField) {
    return existing ?? new Date().toISOString();
  }

  const value = (payload.recordedAt ?? payload.recorded_at ?? payload.playedAt ?? payload.played_at) as unknown;
  if (typeof value !== "string") {
    throw new BadRequestError("recordedAt must be an ISO 8601 string when provided");
  }

  try {
    parseIso(value);
  } catch (error) {
    throw new BadRequestError(`Invalid recordedAt timestamp: ${String(error)}`);
  }

  return value;
};
