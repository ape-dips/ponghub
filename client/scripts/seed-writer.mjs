// Stores what seed-accounts.mjs builds (#327), in exactly the keys and shapes the
// app reads: lib/server/accounts/storage.ts (accounts, their email and GitHub
// indexes, the member and account indexes, stored site admins) and
// lib/server/groupRegistry.ts (the `groups` registry and each league's `g:<id>:`
// namespace). Storage says group where users see league.
//
// It talks to Redis through `kv`: get(key) answers the parsed JSON value or
// null, set(key, value) stores value as JSON, del(key) deletes. Local Redis and
// Upstash's REST API both fit (seed-local-redis.mjs, seed-preview-upstash.mjs).
//
// Reseeding replaces only the previous seed: accounts and leagues whose ids start
// with "seed-". Accounts people made themselves keep their records, memberships
// and site admin rights.
import crypto from "node:crypto";
import { LEGACY_ID, SEED_ID_PREFIX } from "./seed-accounts.mjs";

/** OWASP's baseline, the same as ARGON2ID_POLICY in lib/server/accounts/passwords.ts. */
const ARGON2ID = { memory: 19456, passes: 2, parallelism: 1 };
/** SCRYPT_POLICY there, for a Node without Argon2id. */
const SCRYPT = { ln: 17, r: 8, p: 1 };

const b64 = (bytes) => bytes.toString("base64").replace(/=+$/, "");

/**
 * A PHC string verifyPassword() in lib/server/accounts/passwords.ts accepts:
 * Argon2id where Node has it, scrypt otherwise. `policy` overrides the Argon2id
 * cost (tests use a cheap one).
 */
export function hashSeedPassword(password, policy = ARGON2ID) {
  const salt = crypto.randomBytes(16);
  const message = password.normalize("NFKC");
  return new Promise((resolve, reject) => {
    if (typeof crypto.argon2 === "function") {
      const { memory, passes, parallelism } = policy;
      crypto.argon2("argon2id", { message, nonce: salt, memory, passes, parallelism, tagLength: 32 }, (error, hash) =>
        error ? reject(error) : resolve(`$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${b64(salt)}$${b64(hash)}`),
      );
    } else {
      const { ln, r, p } = SCRYPT;
      const N = 2 ** ln;
      crypto.scrypt(message, salt, 32, { N, r, p, maxmem: 256 * N * r }, (error, hash) =>
        error ? reject(error) : resolve(`$scrypt$ln=${ln},r=${r},p=${p}$${b64(salt)}$${b64(hash)}`),
      );
    }
  });
}

const isSeed = (id) => typeof id === "string" && id.startsWith(SEED_ID_PREFIX);
/** What a league owns in its namespace that the seed writes or a test run may have added. */
const LEAGUE_KEYS = ["players", "matches", "seasons", "tournaments"];

/**
 * Writes `accounts` (buildAccounts()) under `prefix` (the environment's or the
 * worktree's), replacing the previous seed's. `passwordHash` is stored on every
 * account with an email.
 */
export async function writeAccounts(kv, prefix, accounts, passwordHash) {
  const key = (name) => `${prefix}${name}`;
  const list = async (name) => {
    const value = await kv.get(key(name));
    return Array.isArray(value) ? value : [];
  };

  // The previous seed's accounts, with their indexes where they still point at them.
  const userIds = await list("auth:users");
  for (const id of userIds.filter(isSeed)) {
    const user = await kv.get(key(`auth:user:${id}`));
    if (user?.email && (await kv.get(key(`auth:email:${user.email}`))) === id) await kv.del(key(`auth:email:${user.email}`));
    if (user?.githubId !== undefined && (await kv.get(key(`auth:github:${user.githubId}`))) === id) {
      await kv.del(key(`auth:github:${user.githubId}`));
    }
    await kv.del(key(`auth:user:${id}`));
  }

  // The previous seed's leagues, their data and member indexes.
  const stored = await list("groups");
  for (const { id } of stored.filter((g) => isSeed(g?.id))) {
    for (const name of LEAGUE_KEYS) await kv.del(key(`g:${id}:${name}`));
    await kv.del(key(`auth:group-members:${id}`));
  }

  // The new leagues: their data first, then the registry, like POST /backend/leagues.
  for (const { record, players, matches, seasons } of accounts.leagues) {
    await kv.set(key(`${record.keyPrefix}players`), players);
    await kv.set(key(`${record.keyPrefix}matches`), matches);
    await kv.set(key(`${record.keyPrefix}seasons`), seasons);
  }
  const groups = [...stored.filter((g) => !isSeed(g?.id)), ...accounts.leagues.map((l) => l.record)];
  if (groups.length || stored.length) await kv.set(key("groups"), groups);

  for (const user of accounts.users) {
    await kv.set(key(`auth:user:${user.id}`), user.email ? { ...user, passwordHash } : user);
    if (user.email) await kv.set(key(`auth:email:${user.email}`), user.id);
    if (user.githubId !== undefined) await kv.set(key(`auth:github:${user.githubId}`), user.id);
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
