import { expect, type APIRequestContext } from "@playwright/test";
import { authHeaders, listPlayers, type ApiPlayer } from "./api";

// Helpers for tournament specs: build a tournament through the API, work out
// the seeding the app should produce, and clean up afterwards.

export type ApiTournament = {
  id: string;
  name: string;
  status: "active" | "completed";
  winnerId?: number;
  participantIds: number[];
  anyOrder?: true;
  matches: { id: string; round: number; position: number; playerOneId: number | null; playerTwoId: number | null; winnerId?: number; isBye: boolean; matchRecordIds?: number[] }[];
};

export const createTournament = async (
  request: APIRequestContext,
  token: string,
  name: string,
  participants: ApiPlayer[],
  options: { kind?: "knockout" | "groups"; groupCount?: number; advancePerGroup?: 1 | 2 } = {},
): Promise<ApiTournament> => {
  const response = await request.post("/backend/tournaments", {
    headers: authHeaders(token),
    data: { name, participantIds: participants.map((p) => p.id), ...options },
  });
  await expect(response).toBeOK();
  return (await response.json()) as ApiTournament;
};

export const getTournament = async (request: APIRequestContext, id: string): Promise<ApiTournament | undefined> => {
  const response = await request.get("/backend/tournaments");
  await expect(response).toBeOK();
  return ((await response.json()) as ApiTournament[]).find((t) => t.id === id);
};

export const deleteTournament = async (request: APIRequestContext, token: string, id: string) => {
  await request.delete(`/backend/tournaments/${id}`, { headers: authHeaders(token) });
};

/** Current-season rating per player id, exactly as the server seeds by it. */
export const ratingsOf = async (request: APIRequestContext, players: ApiPlayer[]) => {
  const season = (await (await request.get("/backend/seasons/current")).json()) as { id: number };
  const all = (await listPlayers(request)) as (ApiPlayer & { seasons: Record<string, { finalElo: number | null }> })[];
  return new Map(
    players.map((p) => [p.id, all.find((a) => a.id === p.id)?.seasons[String(season.id)]?.finalElo ?? null] as const),
  );
};

/** The players ordered best rating first: seed 1 is element 0. */
export const expectedSeeding = async (request: APIRequestContext, players: ApiPlayer[]) => {
  const ratings = await ratingsOf(request, players);
  const rated = players.map((p) => ({ player: p, rating: ratings.get(p.id) }));
  const values = rated.map((r) => r.rating);
  expect(values.every((v) => typeof v === "number"), "every player needs a rating").toBe(true);
  expect(new Set(values).size, "ratings must be distinct so seeding is unambiguous").toBe(values.length);
  return rated.sort((a, b) => (b.rating as number) - (a.rating as number)).map((r) => r.player);
};

/** A stored game. `scores` follow the match's own `playerIds` order. */
export type StoredMatch = { id: number; playerIds: number[]; winnerId: number; scores: number[] };

export const storedMatches = async (request: APIRequestContext) => {
  const response = await request.get("/backend/matches");
  await expect(response).toBeOK();
  return (await response.json()) as StoredMatch[];
};

/**
 * Gives the players distinct ratings from any starting point: each beats the
 * next two, 11-0. A single chain of wins leaves middle players tied on a fresh
 * database, which would make the seeding ambiguous.
 */
export const spreadRatings = async (
  record: (winner: ApiPlayer, loser: ApiPlayer, scores?: [number, number]) => Promise<unknown>,
  players: ApiPlayer[],
) => {
  for (const [i, winner] of players.entries()) {
    for (const loser of players.slice(i + 1, i + 3)) await record(winner, loser, [11, 0]);
  }
};
