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

/** The group registry as stored, or undefined while nobody has created a group (the legacy group is virtual). */
export function storedGroups(): unknown {
  return fakeRedisStore.getRaw("groups");
}

/** Writes the group registry exactly as given, to test what loading accepts. */
export function seedGroups(groups: unknown[]) {
  fakeRedisStore.setRaw("groups", groups);
}

/** What a group owns in its own namespace (`g:<id>:`), as stored. */
export function groupData(groupId: string) {
  const read = (name: string) => fakeRedisStore.getRaw(`g:${groupId}:${name}`);
  return { seasons: read("seasons"), players: read("players"), matches: read("matches"), tournaments: read("tournaments") };
}

/** Makes a user record look like one saved before groups (#261): no memberships field. */
export function dropMemberships(userId: string) {
  const user = { ...(fakeRedisStore.getRaw(`auth:user:${userId}`) as Record<string, unknown>) };
  delete user.memberships;
  fakeRedisStore.setRaw(`auth:user:${userId}`, user);
}

/**
 * Gives a user `role` in a group, replacing any membership they had there, and
 * lists them in the group's member index like saveUser() does. Prefer the member
 * API (#264) where a test only needs a role; this is for tests that don't go through it.
 */
export function setMembership(userId: string, groupId: string, role: "admin" | "member") {
  const user = fakeRedisStore.getRaw(`auth:user:${userId}`) as { memberships?: { groupId: string }[] };
  const others = (user.memberships ?? []).filter((m) => m.groupId !== groupId);
  fakeRedisStore.setRaw(`auth:user:${userId}`, { ...user, memberships: [...others, { groupId, role }] });
  const index = (fakeRedisStore.getRaw(`auth:group-members:${groupId}`) as string[] | undefined) ?? [];
  if (!index.includes(userId)) fakeRedisStore.setRaw(`auth:group-members:${groupId}`, [...index, userId]);
}
