// Adds a tournament to the freshly seeded data (the seed script has none), so
// /tournament and /tournament/[id] have something to render. Half of round one
// is played, so the bracket shows decided and open matches.
import { createClient } from "redis";
import type { FullConfig } from "@playwright/test";
import { seedTournament } from "../design/seed-tournament";
import { VISUAL_KEY_PREFIX } from "./constants.mjs";

export default async function globalSetup(config: FullConfig) {
  // Start from no tournaments, so reruns against the same Redis don't pile up.
  const redis = createClient({ url: process.env.REDIS_URL || "redis://localhost:6379" });
  await redis.connect();
  await redis.del(`${VISUAL_KEY_PREFIX}tournaments`);
  await redis.disconnect();

  await seedTournament(config.projects[0].use.baseURL!, process.env.PONGHUB_SHARED_SECRET, {
    name: "Dundie Cup",
    participantIds: [1, 2, 3, 4, 5, 6, 7, 8],
    decided: 2,
  });
}
