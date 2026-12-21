// Seeds state that has no API (seasons, old-format tournaments). Everything else should be created
// through the API in tests, so they keep working when the storage format
// changes. This and fakeRedis.ts are the only files that know key names.
import { makeMmrConfig } from "../../fixtures/builders";
import { buildDataset } from "../../../scripts/seed-data.mjs";
import { buildAccounts } from "../../../scripts/seed-accounts.mjs";
import { authUsersOf, seedAuth } from "../../../scripts/seed-auth-users.mjs";
import { writeAccounts } from "../../../scripts/seed-writer.mjs";
import { authDatabase, migrateAuthDatabase } from "./authDatabase";
import { fakeRedisCommands, fakeRedisStore } from "./fakeRedis";
import { GROUP_DATA_KEYS } from "../../../lib/server/groupKeys.mjs";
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

/** The keys under a group's namespace (`g:<id>:`) that are still stored, sorted. */
export function groupKeys(groupId: string): string[] {
  return fakeRedisStore.keys().filter((key) => key.startsWith(`g:${groupId}:`)).sort();
}

/** A group's member index (`auth:group-members:<id>`), or undefined when it isn't stored. */
export function memberIndex(groupId: string): unknown {
  return fakeRedisStore.getRaw(`auth:group-members:${groupId}`);
}

/** The account index (`auth:users`, #324) as stored, or undefined when it isn't. */
export function accountIndex(): unknown {
  return fakeRedisStore.getRaw("auth:users");
}

/** The ids of the site admins made in the UI (`auth:site-admins`, #324), as stored. */
export function storedSiteAdminIds(): string[] {
  return ((fakeRedisStore.getRaw("auth:site-admins") as { userId: string }[] | undefined) ?? []).map((admin) => admin.userId);
}

/** A user's memberships as stored on their record. */
export function storedMemberships(userId: string): unknown {
  return (fakeRedisStore.getRaw(`auth:user:${userId}`) as { memberships?: unknown } | undefined)?.memberships;
}

/** A user's record (`auth:user:<id>`) as stored, or undefined when there is none. */
export function storedAccount(userId: string): Record<string, unknown> | undefined {
  return fakeRedisStore.getRaw(`auth:user:${userId}`) as Record<string, unknown> | undefined;
}

/** Deletes a user's record (`auth:user:<id>`), the way the stores drift when Redis is reset and the accounts database isn't (#354). */
export function forgetAccount(userId: string) {
  fakeRedisStore.deleteRaw(`auth:user:${userId}`);
}

/**
 * An account made with GitHub before Better Auth (#268): a record in Redis with
 * no email and no password. Nothing makes one any more and nothing reads its
 * GitHub id (Better Auth's account table does since #359), so it can't sign in,
 * but production may have them. Answers its id.
 */
export function seedGitHubAccount(github: { id: number; login: string; name: string }, id = `github-${github.id}`): string {
  fakeRedisStore.setRaw(`auth:user:${id}`, {
    id,
    name: github.name,
    githubId: github.id,
    githubLogin: github.login,
    createdAt: new Date().toISOString(),
    memberships: [],
  });
  const index = (fakeRedisStore.getRaw("auth:users") as string[] | undefined) ?? [];
  fakeRedisStore.setRaw("auth:users", [...index, id]);
  return id;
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
  const user = fakeRedisStore.getRaw(`auth:user:${userId}`) as { memberships?: { groupId: string; playerId?: number }[] };
  const others = (user.memberships ?? []).filter((m) => m.groupId !== groupId);
  // Keeps the player the account is linked to there (#332).
  const playerId = user.memberships?.find((m) => m.groupId === groupId)?.playerId;
  const membership = playerId === undefined ? { groupId, role } : { groupId, role, playerId };
  fakeRedisStore.setRaw(`auth:user:${userId}`, { ...user, memberships: [...others, membership] });
  const index = (fakeRedisStore.getRaw(`auth:group-members:${groupId}`) as string[] | undefined) ?? [];
  if (!index.includes(userId)) fakeRedisStore.setRaw(`auth:group-members:${groupId}`, [...index, userId]);
}

/**
 * What `pnpm redis:seed -- --dataset <name>` writes (#327): the legacy league's
 * players, matches and seasons, then the accounts and leagues, through the seed
 * scripts themselves: the accounts into this file's Better Auth database (PGlite),
 * their records into Redis.
 */
export async function seedSampleData(dataset: "office" | "stress" | "empty", now = Date.now()) {
  const { players, matches, seasons } = buildDataset(dataset, { now });
  fakeRedisStore.setRaw("players", players);
  fakeRedisStore.setRaw("matches", matches);
  fakeRedisStore.setRaw("seasons", seasons);
  const kv = {
    get: async (key: string) => fakeRedisStore.getRaw(key) ?? null,
    set: async (key: string, value: unknown) => fakeRedisStore.setRaw(key, value),
    del: async (key: string) => fakeRedisStore.deleteRaw(key),
  };
  const accounts = buildAccounts(dataset, { now });
  await migrateAuthDatabase();
  await seedAuth(authDatabase()).replaceUsers(authUsersOf(accounts));
  await writeAccounts(kv, "", accounts);
}

/** Every stored key and its text, sorted by key: to check a step changed nothing. */
export async function storeSnapshot(): Promise<[string, string | null][]> {
  const keys = fakeRedisStore.keys().sort();
  return Promise.all(keys.map(async (key) => [key, await fakeRedisCommands.get(key)] as [string, string | null]));
}

/**
 * The text of each key a league owns (GROUP_DATA_KEYS), by name, as stored:
 * the legacy league's unprefixed keys without an id, else `g:<id>:`'s. Missing keys are left out.
 */
export async function leagueKeyTexts(groupId?: string): Promise<Record<string, string>> {
  const prefix = groupId ? `g:${groupId}:` : "";
  const texts: Record<string, string> = {};
  for (const name of GROUP_DATA_KEYS) {
    const text = await fakeRedisCommands.get(`${prefix}${name}`);
    if (text !== null) texts[name] = text;
  }
  return texts;
}

/** Holds a league's write lock as a write in progress would (the legacy league's without an id). Answers its release. */
export async function holdWriteLock(groupId?: string): Promise<() => Promise<void>> {
  const key = `${groupId ? `g:${groupId}:` : ""}lock:writes`;
  if (!(await fakeRedisCommands.acquireLock(key, "a-write-in-progress", 60_000))) throw new Error(`${key} is already held`);
  return () => fakeRedisCommands.releaseLock(key, "a-write-in-progress");
}

/** The move's own record of where it is (#413), or undefined before it ran. */
export function storedMoveMarker(): unknown {
  return fakeRedisStore.getRaw("groups:legacy-move");
}

/**
 * The state a move of the legacy league leaves (#413, docs/move-legacy-league.md):
 * its record of the move (`groups:legacy-move`) and the new league in the
 * registry, with a first season. Without `finished`, a move still running.
 */
export function seedLegacyMove(id: string, { finished = true, name = "Tromsø" } = {}) {
  const at = "2026-12-21T12:00:00.000Z";
  fakeRedisStore.setRaw("groups:legacy-move", { id, name, inviteCode: "moved23code", startedAt: at, finishedAt: finished ? at : null });
  const groups = ((fakeRedisStore.getRaw("groups") as { id: string }[] | undefined) ?? []).filter((g) => g.id !== "legacy");
  fakeRedisStore.setRaw("groups", [...groups, { id, keyPrefix: `g:${id}:`, name, inviteCode: "moved23code", createdAt: at }]);
  fakeRedisStore.setRaw(`g:${id}:seasons`, [
    { id: 1, name: null, startDate: at, endDate: null, isActive: true, mmr: makeMmrConfig() },
  ]);
}
