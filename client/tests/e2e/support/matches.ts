import type { APIRequestContext } from "@playwright/test";
import { calculateEloRatings } from "@/lib/elo";
import type { Match, MmrConfig, Player } from "@/lib/types";
import type { ApiPlayer } from "./api";

// Reads what the API stored, so specs can derive exact expectations (rows,
// records, ratings) for their own players however many earlier tests or runs
// already recorded matches for them.

export const listStoredMatches = async (request: APIRequestContext): Promise<Match[]> =>
  (await request.get("/backend/matches")).json();

export const activeMmr = async (request: APIRequestContext): Promise<MmrConfig> =>
  ((await (await request.get("/backend/seasons/current")).json()) as { mmr: MmrConfig }).mmr;

const involving = (matches: Match[], ...ids: number[]) =>
  matches.filter((m) => ids.every((id) => m.playerIds.includes(id)));

/** Matches that include all the given players, newest first (ties keep storage order, like the page). */
export const newestFirst = (matches: Match[], ...ids: number[]) =>
  involving(matches, ...ids).sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt));

export const record = (matches: Match[], playerId: number) => {
  const mine = involving(matches, playerId);
  const wins = mine.filter((m) => m.winnerId === playerId).length;
  return { wins, losses: mine.length - wins, played: mine.length };
};

/** The rating the app shows for a player: ELO replayed from all matches, rounded. */
export const displayedRating = (players: ApiPlayer[], matches: Match[], mmr: MmrConfig, playerId: number) =>
  Math.round(calculateEloRatings(players as Player[], matches, mmr).get(playerId)!);

/** The row text the history page shows for a match. */
export const rowText = (match: Match, names: Map<number, string>) =>
  `${names.get(match.playerIds[0])} ${match.scores[0]}-${match.scores[1]} ${names.get(match.playerIds[1])}`;
