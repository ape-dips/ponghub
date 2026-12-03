// Seeds state that has no API (seasons, old-format tournaments). Everything else should be created
// through the API in tests, so they keep working when the storage format
// changes. This and fakeRedis.ts are the only files that know key names.
import { makeMmrConfig } from "../../fixtures/builders";
import { fakeRedisStore } from "./fakeRedis";
import type { MmrConfig } from "@/lib/types";

type SeasonSeed = {
  id: number;
  isActive: boolean;
  name?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  mmr?: Partial<MmrConfig>;
  seasonWinnerId?: number | null;
};

export function seedSeasons(seasons: SeasonSeed[]) {
  fakeRedisStore.setRaw(
    "seasons",
    seasons.map((s) => ({
      name: null,
      startDate: null,
      endDate: null,
      ...s,
      mmr: makeMmrConfig(s.mmr),
    })),
  );
}

/**
 * Writes tournaments exactly as given, to test data the API can no longer
 * create (old storage formats). New tournaments go through the API.
 */
export function seedTournaments(tournaments: unknown[]) {
  fakeRedisStore.setRaw("tournaments", tournaments);
}
