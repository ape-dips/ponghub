import { expect, type APIRequestContext } from "@playwright/test";
import { calculateEloRatings } from "@/lib/elo";
import type { Match, MmrConfig, Player } from "@/lib/types";
import { authHeaders, createPlayer, listPlayers, recordMatch, type ApiPlayer } from "./api";

// A small, fixed league with a known history, shared by the read-only stats
// pages (insights, compare, matchup). Global setup rebuilds it before every
// run: it deletes the matches these players have and records the ones below
// again, one at a time. So the pages' numbers are exact on every run, and no
// test ever writes while another runs (player writes aren't atomic yet: #140).

export const RIVALRY = {
  ada: "E2E Rivalry Ada",
  ben: "E2E Rivalry Ben",
  cy: "E2E Rivalry Cy",
  /** Never plays: the empty state. */
  dee: "E2E Rivalry Dee",
} as const;

type Who = keyof typeof RIVALRY;
export type Rival = ApiPlayer & { who: Who };

/** In recording order. Ada: W W L W (3-1, longest streak 2). Ben: L W L. Cy: L. */
export const RIVALRY_MATCHES: { winner: Who; loser: Who; scores: [number, number] }[] = [
  { winner: "ada", loser: "ben", scores: [11, 7] },
  { winner: "ada", loser: "cy", scores: [11, 5] },
  { winner: "ben", loser: "ada", scores: [11, 9] },
  { winner: "ada", loser: "ben", scores: [11, 8] },
];

type StoredMatch = { id: number; playerIds: [number, number] };

export const prepareRivalry = async (request: APIRequestContext, token: string) => {
  const existing = new Map((await listPlayers(request)).map((p) => [p.name, p]));
  const players = {} as Record<Who, ApiPlayer>;
  for (const who of Object.keys(RIVALRY) as Who[]) {
    players[who] = existing.get(RIVALRY[who]) ?? (await createPlayer(request, token, RIVALRY[who]));
  }

  const ids = new Set(Object.values(players).map((p) => p.id));
  const stored = (await (await request.get("/backend/matches")).json()) as StoredMatch[];
  for (const match of stored.filter((m) => m.playerIds.some((id) => ids.has(id)))) {
    const response = await request.delete(`/backend/matches/${match.id}`, { headers: authHeaders(token) });
    await expect(response).toBeOK();
  }

  for (const { winner, loser, scores } of RIVALRY_MATCHES) {
    await recordMatch(request, token, { winner: players[winner], loser: players[loser], scores });
  }
};

/** The league's players as stored, plus the ELO each should have after RIVALRY_MATCHES. */
export const loadRivalry = async (request: APIRequestContext) => {
  const all = await listPlayers(request);
  const rivals = {} as Record<Who, Rival>;
  for (const who of Object.keys(RIVALRY) as Who[]) {
    const player = all.find((p) => p.name === RIVALRY[who]);
    if (!player) throw new Error(`Missing "${RIVALRY[who]}": global setup didn't run?`);
    rivals[who] = { ...player, who };
  }

  const season = (await (await request.get("/backend/seasons/current")).json()) as { mmr?: MmrConfig } | null;
  const asPlayers: Player[] = Object.values(rivals).map((p) => ({ id: p.id, name: p.name, seasons: {} }));
  const asMatches: Match[] = RIVALRY_MATCHES.map(({ winner, loser, scores }, index) => ({
    id: index + 1,
    recordedAt: new Date(Date.UTC(2026, 0, 1, 12, index)).toISOString(),
    playerIds: [rivals[winner].id, rivals[loser].id],
    winnerId: rivals[winner].id,
    scores,
  }));
  const ratings = calculateEloRatings(asPlayers, asMatches, season?.mmr);
  // As the app shows ELO: a whole number with no thousands separator.
  const elo = (who: Who) => String(Math.round(ratings.get(rivals[who].id) ?? Number.NaN));

  return { ...rivals, elo };
};

export type Rivalry = Awaited<ReturnType<typeof loadRivalry>>;
