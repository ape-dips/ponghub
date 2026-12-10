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
  formats?: { group?: string; knockout: string; final: string };
  groups?: { id: string; name: string; playerIds: number[] }[];
  matches: { id: string; groupId?: string; round: number; position: number; playerOneId: number | null; playerTwoId: number | null; winnerId?: number; isBye: boolean; matchRecordIds?: number[]; format?: string; scores?: [number, number][] }[];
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

/** Two players with the same rating, or null when every rating differs. */
const firstTie = (players: ApiPlayer[], ratings: Map<number, number | null>): [ApiPlayer, ApiPlayer] | null => {
  const seen = new Map<number | null, ApiPlayer>();
  for (const player of players) {
    const rating = ratings.get(player.id) ?? null;
    const other = seen.get(rating);
    if (other) return [other, player];
    seen.set(rating, player);
  }
  return null;
};

/**
 * Gives the players distinct ratings, so any subset of them seeds unambiguously.
 * Each beats the next two, 11-0. That alone isn't enough: the players keep
 * their matches across tests and runs, ratings are whole numbers, and two of a
 * worker's players can land on the same one (#235). So the ratings are read
 * back, and any two still tied play once more, until no two are equal.
 */
export const spreadRatings = async (
  record: (winner: ApiPlayer, loser: ApiPlayer, scores?: [number, number]) => Promise<unknown>,
  request: APIRequestContext,
  players: ApiPlayer[],
) => {
  for (const [i, winner] of players.entries()) {
    for (const loser of players.slice(i + 1, i + 3)) await record(winner, loser, [11, 0]);
  }
  // A win moves both players' ratings, so it can make a new tie; each round
  // breaks one. Twenty is far more than six players ever need.
  for (let round = 0; round < 20; round++) {
    const tie = firstTie(players, await ratingsOf(request, players));
    if (!tie) return;
    await record(tie[0], tie[1], [11, 0]);
  }
  throw new Error(`spreadRatings: ${players.map((p) => p.name).join(", ")} still share a rating after 20 tie-breaks`);
};
