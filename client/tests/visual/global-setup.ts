// Adds a tournament to the freshly seeded data (the seed script has none), so
// /tournament and /tournament/[id] have something to render. Goes through the
// API so the stored shape stays the app's own; the server clock is frozen, so
// createdAt and every derived match are the same on every run.
import { createClient } from "redis";
import { request, type FullConfig } from "@playwright/test";
import { VISUAL_KEY_PREFIX } from "./constants.mjs";

export default async function globalSetup(config: FullConfig) {
  // Start from no tournaments, so reruns against the same Redis don't pile up.
  const redis = createClient({ url: process.env.REDIS_URL || "redis://localhost:6379" });
  await redis.connect();
  await redis.del(`${VISUAL_KEY_PREFIX}tournaments`);
  await redis.disconnect();

  const api = await request.newContext({ baseURL: config.projects[0].use.baseURL });
  const login = await api.post("/backend/auth/login", { data: { code: process.env.PONGHUB_SHARED_SECRET } });
  if (!login.ok()) throw new Error(`visual setup: login failed (${login.status()})`);
  const headers = { "X-Ponghub-Token": (await login.json()).token as string };

  const created = await api.post("/backend/tournaments", {
    headers,
    data: { name: "Dundie Cup", participantIds: [1, 2, 3, 4, 5, 6, 7, 8] },
  });
  if (!created.ok()) throw new Error(`visual setup: create tournament failed (${created.status()})`);
  const tournament = (await created.json()) as {
    id: string;
    matches: { id: string; round: number; playerOneId: number | null; playerTwoId: number | null }[];
  };

  // Play half of round one, so the bracket shows decided and open matches.
  const roundOne = tournament.matches.filter((m) => m.round === 0 && m.playerOneId && m.playerTwoId);
  if (roundOne.length < 2) throw new Error("visual setup: expected at least two playable first-round matches");
  for (const match of roundOne.slice(0, 2)) {
    const recorded = await api.put(`/backend/tournaments/${tournament.id}/matches/${match.id}`, {
      headers,
      data: { winnerId: match.playerOneId, scores: [[11, 7]], format: "bo1" },
    });
    if (!recorded.ok()) throw new Error(`visual setup: record match failed (${recorded.status()})`);
  }
  await api.dispose();
}
