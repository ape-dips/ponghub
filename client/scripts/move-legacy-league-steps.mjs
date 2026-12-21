// The steps of moving the legacy league to a normal league (#413, part of #334),
// for scripts/move-legacy-league.mjs. The runbook is docs/move-legacy-league.md.
//
// The legacy league keeps its data in unprefixed keys (after the environment's
// prefix). This copies each key it owns (GROUP_DATA_KEYS, the same list
// KvStorage uses, never a key scan) to `g:<id>:` under a new league id, checks
// each copy is the same text byte for byte, registers the league (the legacy
// league's name and invite code, else a new code), moves every membership in
// "legacy" to the new id, checks the copies again and only then deletes the old
// keys. It holds the write locks of the legacy league, the new league, the
// registry and the accounts while it runs, so no write lands in between.
//
// It records where it is in `groups:legacy-move` ({ id, name, inviteCode,
// startedAt, finishedAt }) before it changes anything, so a run that stopped
// half way finishes the same move when run again, and a run after a finished
// move changes nothing.
//
// `store` talks to Redis in stored text (no JSON parsing on the way):
//   type(key)                      "string", "none" or another Redis type
//   get(key) / set(key, text)      the stored text, null when missing
//   copy(from, to)                 COPY from to REPLACE; true when it copied
//   del(key)
//   acquireLock(key, token, ttlMs) SET key token NX PX ttlMs; true when taken
//   releaseLock(key, token)        deletes the lock only while token holds it
import crypto from "node:crypto";
import { GROUP_DATA_KEYS, GROUP_WRITE_LOCK } from "../lib/server/groupKeys.mjs";

const LEGACY_ID = "legacy";
// The legacy league's name while it has no stored record (LEGACY_NAME in lib/server/groups.ts).
const LEGACY_NAME = "Tromsø";
const MARKER = "groups:legacy-move";
// Far longer than the move takes (a few dozen commands); it stops before a lock could run out.
const LOCK_TTL_MS = 120_000;

const randomString = (alphabet, length) => Array.from({ length }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");
// The same shapes as newGroupId() and newInviteCode() in lib/server/groupRegistry.ts.
const randomGroupId = () => randomString("abcdefghijklmnopqrstuvwxyz0123456789", 12);
const randomInviteCode = () => randomString("abcdefghjkmnpqrstuvwxyz23456789", 10);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The stored JSON at `key`, or `fallback` when it's missing. */
async function readJson(store, key, fallback) {
  const text = await store.get(key);
  if (text === null) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${key} isn't JSON; nothing changed`);
  }
}

const writeJson = (store, key, value) => store.set(key, JSON.stringify(value));
const asList = (value) => (Array.isArray(value) ? value : []);
const memberIndexKey = (prefix, groupId) => `${prefix}auth:group-members:${groupId}`;

/**
 * What the move would do now: the keys to copy, the record to register and the
 * accounts to move. Reads only.
 */
async function plan(store, { prefix, newId, newInviteCode, now }) {
  const marker = await readJson(store, `${prefix}${MARKER}`, null);
  const registry = asList(await readJson(store, `${prefix}groups`, []));
  const stored = registry.find((g) => g?.id === LEGACY_ID);
  const id = marker?.id ?? newId();
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) || id === LEGACY_ID) throw new Error(`Invalid league id ${JSON.stringify(id)}`);

  const keys = [];
  for (const name of GROUP_DATA_KEYS) {
    const from = `${prefix}${name}`;
    const type = await store.type(from);
    if (type !== "string" && type !== "none") {
      throw new Error(`${from} is a Redis ${type}, not a string; nothing changed. See docs/move-legacy-league.md`);
    }
    keys.push({ name, from, to: `${prefix}g:${id}:${name}`, exists: type === "string" });
  }

  // Accounts are found through the indexes, never a scan: the league's member
  // index and the account index (#324) between them list every account since #264.
  const legacyIndex = asList(await readJson(store, memberIndexKey(prefix, LEGACY_ID), []));
  const userIds = [...new Set([...legacyIndex, ...asList(await readJson(store, `${prefix}auth:users`, []))])];
  const users = [];
  for (const userId of userIds) {
    const user = await readJson(store, `${prefix}auth:user:${userId}`, null);
    if (asList(user?.memberships).some((m) => m?.groupId === LEGACY_ID)) users.push(user);
  }

  const record = {
    id,
    keyPrefix: `g:${id}:`,
    name: marker?.name ?? stored?.name ?? LEGACY_NAME,
    inviteCode: marker?.inviteCode ?? stored?.inviteCode ?? newInviteCode(),
    createdAt: marker?.startedAt ?? now(),
  };
  const empty = !marker && !stored && keys.every((k) => !k.exists) && users.length === 0 && legacyIndex.length === 0;
  return { marker, registry, record, keys, users, legacyIndex, empty };
}

function describePlan({ marker, record, keys, users, legacyIndex }, prefix, log) {
  log(marker ? `Finishing the move to ${record.id} started ${marker.startedAt}.` : `Moving the legacy league to the new league ${record.id}.`);
  log(`Keys (prefix ${JSON.stringify(prefix)}):`);
  for (const k of keys) log(`  ${k.from} -> ${k.to}${k.exists ? "" : " (not stored, skipped)"}`);
  log(`Registry: ${JSON.stringify(record)}; the legacy league's stored record, if any, is removed.`);
  log(`Memberships: ${users.length} account(s) move from "legacy" to "${record.id}": ${users.map((u) => u.id).join(", ") || "none"}.`);
  log(`Member index: ${legacyIndex.length} id(s) move to ${memberIndexKey(prefix, record.id)}.`);
}

/** Takes every lock in order, waiting up to `waitMs` for each; answers how to release them. */
async function lockAll(store, keys, waitMs) {
  const token = crypto.randomUUID();
  const held = [];
  const release = async () => {
    for (const key of held.reverse()) await store.releaseLock(key, token).catch(() => {});
  };
  for (const key of keys) {
    const deadline = Date.now() + waitMs;
    while (!(await store.acquireLock(key, token, LOCK_TTL_MS))) {
      if (Date.now() >= deadline) {
        await release();
        throw new Error(`Another change holds ${key}; nothing changed. Run it again in a moment.`);
      }
      await sleep(100);
    }
    held.push(key);
  }
  return release;
}

/** Throws unless every stored key's copy is the same text. */
async function verify(store, keys) {
  for (const k of keys) {
    const source = await store.get(k.from);
    if (source === null) continue;
    if ((await store.get(k.to)) !== source) {
      throw new Error(`The copy of ${k.from} at ${k.to} doesn't match; nothing deleted. See docs/move-legacy-league.md`);
    }
  }
}

/** Every write of the move, inside the locks. Each step can run again after a stop. */
async function applyMove(store, steps, { prefix, now, log, startedAt }) {
  const { marker, registry, record, keys, users, legacyIndex } = steps;
  const inTime = () => {
    if (Date.now() - startedAt > LOCK_TTL_MS / 2) throw new Error("The move took too long for its locks; run it again to finish it.");
  };
  if (!marker) {
    for (const k of keys) {
      if ((await store.type(k.to)) !== "none") throw new Error(`${k.to} already exists; nothing changed`);
    }
    await writeJson(store, `${prefix}${MARKER}`, { id: record.id, name: record.name, inviteCode: record.inviteCode, startedAt: record.createdAt, finishedAt: null });
  }

  for (const k of keys) if (await store.get(k.from) !== null) await store.copy(k.from, k.to);
  await verify(store, keys);
  log("Copied and checked every key.");
  inTime();

  // Kept in place on a second run; the legacy league's stored record goes.
  const withoutLegacy = registry.filter((g) => g?.id !== LEGACY_ID);
  const groups = withoutLegacy.some((g) => g?.id === record.id) ? withoutLegacy : [...withoutLegacy, record];
  await writeJson(store, `${prefix}groups`, groups);
  log(`Registered ${record.id} (${record.name}).`);

  for (const user of users) {
    // One membership per league: if the new one is somehow there already, the legacy one just goes.
    const moved = user.memberships.some((m) => m?.groupId === record.id);
    const memberships = moved
      ? user.memberships.filter((m) => m?.groupId !== LEGACY_ID)
      : user.memberships.map((m) => (m?.groupId === LEGACY_ID ? { ...m, groupId: record.id } : m));
    await writeJson(store, `${prefix}auth:user:${user.id}`, { ...user, memberships });
  }
  const movedIndex = asList(await readJson(store, memberIndexKey(prefix, record.id), []));
  if (legacyIndex.length) {
    await writeJson(store, memberIndexKey(prefix, record.id), [...movedIndex, ...legacyIndex.filter((id) => !movedIndex.includes(id))]);
    await store.del(memberIndexKey(prefix, LEGACY_ID));
  }
  log(`Moved ${users.length} account(s) and the member index.`);
  inTime();

  await verify(store, keys);
  for (const k of keys) if (await store.get(k.from) !== null) await store.del(k.from);
  log("Deleted the legacy league's keys.");

  const started = marker?.startedAt ?? record.createdAt;
  await writeJson(store, `${prefix}${MARKER}`, { id: record.id, name: record.name, inviteCode: record.inviteCode, startedAt: started, finishedAt: now() });
}

/**
 * Moves the legacy league under `prefix` (the environment's: "" in production,
 * "preview:", a worktree's) to a normal league. Without `apply` it only prints
 * the plan. Answers { status: "nothing" | "planned" | "moved" | "done", id }.
 */
export async function moveLegacyLeague(store, options) {
  const {
    prefix,
    apply = false,
    log = console.info,
    newId = randomGroupId,
    newInviteCode = randomInviteCode,
    now = () => new Date().toISOString(),
    lockWaitMs = 10_000,
  } = options;
  if (typeof prefix !== "string") throw new Error("moveLegacyLeague needs the environment's key prefix");

  const marker = await readJson(store, `${prefix}${MARKER}`, null);
  if (marker?.finishedAt) {
    log(`The legacy league was already moved to ${marker.id} on ${marker.finishedAt}; nothing changed.`);
    const since = [];
    for (const name of GROUP_DATA_KEYS) if ((await store.type(`${prefix}${name}`)) !== "none") since.push(`${prefix}${name}`);
    if (since.length) log(`Written to the legacy league since, not moved: ${since.join(", ")}. See docs/move-legacy-league.md.`);
    return { status: "done", id: marker.id };
  }

  const context = { prefix, newId, newInviteCode, now };
  if (!apply) {
    const steps = await plan(store, context);
    if (steps.empty) {
      log("The legacy league has no data, members or stored record; nothing to move.");
      return { status: "nothing", id: null };
    }
    describePlan(steps, prefix, log);
    log("Dry run: nothing changed. Run it again with --apply to move.");
    return { status: "planned", id: steps.record.id };
  }

  // The id comes from the marker or is new; the plan is read again inside the locks.
  const id = marker?.id ?? newId();
  const fixedId = () => id;
  const release = await lockAll(
    store,
    [`${prefix}${GROUP_WRITE_LOCK}`, `${prefix}g:${id}:${GROUP_WRITE_LOCK}`, `${prefix}groups:${GROUP_WRITE_LOCK}`, `${prefix}auth:${GROUP_WRITE_LOCK}`],
    lockWaitMs,
  );
  const startedAt = Date.now();
  try {
    const steps = await plan(store, { ...context, newId: fixedId });
    if (steps.empty) {
      log("The legacy league has no data, members or stored record; nothing to move.");
      return { status: "nothing", id: null };
    }
    describePlan(steps, prefix, log);
    await applyMove(store, steps, { prefix, now, log, startedAt });
    log(`Done: the legacy league is now ${id}.`);
    return { status: "moved", id };
  } finally {
    await release();
  }
}
