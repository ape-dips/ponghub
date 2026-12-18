// Stores what seed-accounts.mjs builds (#327), in exactly the keys and shapes the
// app reads: lib/server/accounts/storage.ts (accounts, the member and account
// indexes, stored site admins) and
// lib/server/groupRegistry.ts (the `groups` registry and each league's `g:<id>:`
// namespace). Storage says group where users see league.
//
// It talks to Redis through `kv`: get(key) answers the parsed JSON value or
// null, set(key, value) stores value as JSON, del(key) deletes. Local Redis and
// Upstash's REST API both fit (seed-local-redis.mjs, seed-preview-upstash.mjs,
// which writes no accounts and takes away an earlier seed's: seedPreview()).
//
// Reseeding replaces only the previous seed: accounts and leagues whose ids start
// with "seed-". Accounts people made themselves keep their records, memberships
// and site admin rights. The accounts themselves (email, password) are Better
// Auth's, in Postgres: seed-auth-users.mjs writes them first (#356).
import { LEGACY_ID, SEED_ID_PREFIX } from "./seed-accounts.mjs";
import { buildDataset } from "./seed-data.mjs";

const isSeed = (id) => typeof id === "string" && id.startsWith(SEED_ID_PREFIX);
/** What a league owns in its namespace that the seed writes or a test run may have added. */
const LEAGUE_KEYS = ["players", "matches", "seasons", "tournaments"];

/** A Better Auth user's record as storage.ts saves it: the email is Postgres'. */
const userRecord = (user) => {
  if (!user.betterAuth) return user;
  const record = { ...user };
  delete record.email;
  return record;
};

const keyFn = (prefix) => (name) => `${prefix}${name}`;
const listFn = (kv, key) => async (name) => {
  const value = await kv.get(key(name));
  return Array.isArray(value) ? value : [];
};

/**
 * Deletes the previous seed's accounts among `userIds`, with their indexes where
 * they still point at them (auth:email:* only from seeds before Better Auth,
 * auth:github:* from seeds before #359).
 */
async function deleteSeedUsers(kv, key, userIds) {
  for (const id of userIds.filter(isSeed)) {
    const user = await kv.get(key(`auth:user:${id}`));
    if (user?.email && (await kv.get(key(`auth:email:${user.email}`))) === id) await kv.del(key(`auth:email:${user.email}`));
    if (user?.githubId !== undefined && (await kv.get(key(`auth:github:${user.githubId}`))) === id) {
      await kv.del(key(`auth:github:${user.githubId}`));
    }
    await kv.del(key(`auth:user:${id}`));
  }
}

/** Deletes the previous seed's leagues among `stored` (the registry): their data and member indexes. */
async function deleteSeedLeagues(kv, key, stored) {
  for (const { id } of stored.filter((g) => isSeed(g?.id))) {
    for (const name of LEAGUE_KEYS) await kv.del(key(`g:${id}:${name}`));
    await kv.del(key(`auth:group-members:${id}`));
  }
}

/**
 * Writes `accounts` (buildAccounts()) under `prefix` (the environment's or the
 * worktree's), replacing the previous seed's.
 */
export async function writeAccounts(kv, prefix, accounts) {
  const key = keyFn(prefix);
  const list = listFn(kv, key);

  const userIds = await list("auth:users");
  await deleteSeedUsers(kv, key, userIds);
  const stored = await list("groups");
  await deleteSeedLeagues(kv, key, stored);

  // The new leagues: their data first, then the registry, like POST /backend/leagues.
  for (const { record, players, matches, seasons } of accounts.leagues) {
    await kv.set(key(`${record.keyPrefix}players`), players);
    await kv.set(key(`${record.keyPrefix}matches`), matches);
    await kv.set(key(`${record.keyPrefix}seasons`), seasons);
  }
  const groups = [...stored.filter((g) => !isSeed(g?.id)), ...accounts.leagues.map((l) => l.record)];
  if (groups.length || stored.length) await kv.set(key("groups"), groups);

  for (const user of accounts.users) {
    await kv.set(key(`auth:user:${user.id}`), userRecord(user));
  }
  await kv.set(key("auth:users"), [...userIds.filter((id) => !isSeed(id)), ...accounts.users.map((u) => u.id)]);

  // Member indexes: whoever else joined stays, in order, followed by the seed's
  // members. Built from the other accounts' memberships too, so someone who
  // joined a seed league is listed again when a reseed brings it back.
  const others = [];
  for (const id of userIds.filter((id) => !isSeed(id))) {
    const user = await kv.get(key(`auth:user:${id}`));
    if (user) others.push(user);
  }
  const memberOf = (users, groupId) =>
    users.filter((u) => Array.isArray(u.memberships) && u.memberships.some((m) => m.groupId === groupId)).map((u) => u.id);
  for (const groupId of [LEGACY_ID, ...groups.map((g) => g.id).filter((id) => id !== LEGACY_ID)]) {
    const before = await list(`auth:group-members:${groupId}`);
    const listed = before.filter((id) => !isSeed(id));
    const missing = memberOf(others, groupId).filter((id) => !listed.includes(id));
    const ids = [...listed, ...missing, ...memberOf(accounts.users, groupId)];
    if (ids.length || before.length) await kv.set(key(`auth:group-members:${groupId}`), ids);
  }

  const admins = (await list("auth:site-admins")).filter((a) => !isSeed(a?.userId));
  await kv.set(key("auth:site-admins"), [...admins, ...accounts.siteAdmins]);
}

/**
 * Takes the previous seed's accounts and leagues away from under `prefix`:
 * their records, memberships, member indexes and stored site admins. Writes a
 * list only when it held a seed id, so a store without any writes nothing.
 * Accounts people made keep everything.
 */
export async function removeSeedAccounts(kv, prefix) {
  const key = keyFn(prefix);
  const list = listFn(kv, key);
  const without = async (name, isSeedEntry) => {
    const before = await list(name);
    if (before.some(isSeedEntry)) await kv.set(key(name), before.filter((entry) => !isSeedEntry(entry)));
  };

  const userIds = await list("auth:users");
  await deleteSeedUsers(kv, key, userIds);
  await without("auth:users", isSeed);
  const stored = await list("groups");
  await deleteSeedLeagues(kv, key, stored);
  await without("groups", (g) => isSeed(g?.id));
  for (const { id } of [{ id: LEGACY_ID }, ...stored.filter((g) => !isSeed(g?.id))]) await without(`auth:group-members:${id}`, isSeed);
  await without("auth:site-admins", (a) => isSeed(a?.userId));
}

/**
 * The preview seed (#398): the office dataset in the legacy league under
 * `prefix`, and no accounts. Previews are public, so a seeded account with the
 * README's password would let anyone with a preview URL sign in; the accounts
 * an earlier preview seed wrote are taken away.
 */
export async function seedPreview(kv, prefix) {
  const { players, matches, seasons } = buildDataset("office");
  await kv.set(`${prefix}players`, players);
  await kv.set(`${prefix}matches`, matches);
  await kv.set(`${prefix}seasons`, seasons);
  await removeSeedAccounts(kv, prefix);
  return { players, matches, seasons };
}
