import { createClient } from "redis";
import { currentWorktreeEnv } from "../../../scripts/worktree-env.mjs";
import type { MmrConfig } from "@/lib/types";

// There is no API for seasons: production flips them by editing the `seasons`
// key by hand (docs/season-cutover.md). So e2e does the same, straight in Redis.
// This is the only e2e file that knows the key name (the integration harness has
// the same exception in harness/seed.ts). Only for *.serial.spec.ts files: it
// changes global state.

const redisUrl = () => process.env.REDIS_URL?.trim() || "redis://localhost:6379";
const seasonsKey = () => `${process.env.PONGHUB_KEY_PREFIX ?? currentWorktreeEnv().keyPrefix}seasons`;

export type SeasonSeed = {
  id: number;
  isActive: boolean;
  name?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  seasonWinnerId?: number | null;
  mmr?: Partial<MmrConfig>;
};

const DEFAULT_MMR: MmrConfig = { initialRating: 400, baseCoefficient: 64, minMargin: 1, maxMargin: 11 };

const withRedis = async <T>(run: (get: () => Promise<string | null>, set: (value: string | null) => Promise<void>) => Promise<T>) => {
  const client = createClient({ url: redisUrl() });
  await client.connect();
  try {
    return await run(
      () => client.get(seasonsKey()),
      async (value) => {
        if (value === null) await client.del(seasonsKey());
        else await client.set(seasonsKey(), value);
      },
    );
  } finally {
    await client.quit();
  }
};

/** Replaces all seasons. Returns the previous raw value for restoreSeasons(). */
export const replaceSeasons = (seasons: SeasonSeed[]) =>
  withRedis(async (get, set) => {
    const previous = await get();
    await set(
      JSON.stringify(
        seasons.map((s) => ({ name: null, startDate: null, endDate: null, ...s, mmr: { ...DEFAULT_MMR, ...s.mmr } })),
      ),
    );
    return previous;
  });

export const restoreSeasons = (previous: string | null) => withRedis(async (_get, set) => set(previous));
