import "server-only";

import crypto from "node:crypto";
import { UpstashRedisClient, type RedisClient } from "@/lib/server/redis-client";
import { KvStorage, envKey } from "@/lib/server/storage";
import { LEGACY_GROUP_ID, LEGACY_NAME, groupRef, type GroupRef } from "@/lib/server/groups";
import { BadRequestError, ServerError } from "@/lib/server/errors";
import { legacyMovedTo } from "@/lib/server/legacyMove";

// The league registry (#257): one global list of every league, at the key
// "groups" (after the environment prefix). A league is addressed by its id and
// has only a display name (#323); records stored with a `slug` still load and
// drop it. The legacy group (today's league)
// exists even when the list doesn't mention it, so deploying this writes
// nothing to production. Its record is stored only once something about it
// changes, such as its own invite code (#264). Once the legacy group has moved
// to a normal league (#413), it is left out of every list (#414).

export type GroupRecord = GroupRef & {
  name: string;
  /** Null for the legacy group until it gets its own: PONGHUB_SHARED_SECRET is its code until then. */
  inviteCode: string | null;
  /** Null for the legacy group, which existed before the registry. */
  createdAt: string | null;
};

const GROUPS = "groups";
export const MAX_NAME_LENGTH = 60;
// No 0/o, 1/l/i: the code is read out loud and typed from a screen.
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const CODE_LENGTH = 10;

export const LEGACY_RECORD: GroupRecord = Object.freeze({
  id: LEGACY_GROUP_ID,
  keyPrefix: "",
  name: LEGACY_NAME,
  inviteCode: null,
  createdAt: null,
});

/** A new league's name from `POST /backend/leagues`: trimmed, 1 to MAX_NAME_LENGTH characters. */
export function parseLeagueInput(body: unknown): { name: string } {
  const { name: rawName } = (body ?? {}) as Record<string, unknown>;
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (!name) throw new BadRequestError("Enter the league's name");
  if (name.length > MAX_NAME_LENGTH) throw new BadRequestError(`League names can be at most ${MAX_NAME_LENGTH} characters`);
  return { name };
}

/** The league already called `name`, ignoring case, or undefined. */
export const leagueNamed = (groups: GroupRecord[], name: string): GroupRecord | undefined =>
  groups.find((g) => g.name.toLocaleLowerCase("en") === name.toLocaleLowerCase("en"));

const randomString = (alphabet: string, length: number) =>
  Array.from({ length }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");

/** 12 of [a-z0-9]: about 62 bits, so ids never collide in practice. */
export const newGroupId = () => randomString("abcdefghijklmnopqrstuvwxyz0123456789", 12);

/** About 49 bits; wrong guesses are limited (lib/server/accounts/limits.ts). */
export const newInviteCode = () => randomString(CODE_ALPHABET, CODE_LENGTH);

/** The code that joins `group` now: its own, or the shared code for the legacy group without one. */
export function inviteCodeOf(group: GroupRecord): string | null {
  if (group.inviteCode) return group.inviteCode;
  if (group.id !== LEGACY_GROUP_ID) return null;
  return process.env.PONGHUB_SHARED_SECRET?.trim() || null;
}

const digest = (value: string) => crypto.createHash("sha256").update(value).digest();
/** Constant time, so response times don't leak how much of a code was right. */
const sameCode = (a: string, b: string) => crypto.timingSafeEqual(digest(a), digest(b));

/**
 * A stored record, checked so a corrupt or planted one can't point a group at
 * another group's keys. A `slug` from before #323 is ignored and not saved again.
 */
function validate(raw: unknown): GroupRecord {
  const record = (raw ?? {}) as Record<string, unknown>;
  const { id, keyPrefix, name, inviteCode, createdAt } = record;
  let ref: GroupRef | null = null;
  try {
    ref = typeof id === "string" ? groupRef(id) : null;
  } catch {
    ref = null;
  }
  const valid =
    ref !== null &&
    keyPrefix === ref.keyPrefix &&
    typeof name === "string" &&
    (inviteCode === null || inviteCode === undefined || typeof inviteCode === "string") &&
    (createdAt === null || createdAt === undefined || typeof createdAt === "string");
  if (!valid) throw new ServerError(`The group registry has an invalid group: ${JSON.stringify(id)}`);
  return { id: ref!.id, keyPrefix: ref!.keyPrefix, name, inviteCode: inviteCode ?? null, createdAt: createdAt ?? null };
}

export class GroupRegistry {
  private readonly client: RedisClient;
  // KvStorage's lock under the "groups:" namespace: its key is groups:lock:writes.
  private readonly lock: KvStorage;

  constructor(client: RedisClient = new UpstashRedisClient()) {
    this.client = client;
    this.lock = new KvStorage(client, { namespace: "groups:" });
  }

  withWriteLock<T>(write: () => Promise<T>): Promise<T> {
    return this.lock.withWriteLock(write);
  }

  /** The groups as stored, without the virtual legacy record. */
  private async loadStored(): Promise<GroupRecord[]> {
    return ((await this.client.get<unknown>(envKey(GROUPS))) ?? []).map(validate);
  }

  /** Every group, the legacy one included whether or not it is stored, until it has moved. */
  async list(): Promise<GroupRecord[]> {
    const [stored, movedTo] = await Promise.all([this.loadStored(), legacyMovedTo(this.client)]);
    if (movedTo) return stored.filter((g) => g.id !== LEGACY_GROUP_ID);
    return stored.some((g) => g.id === LEGACY_GROUP_ID) ? stored : [LEGACY_RECORD, ...stored];
  }

  /** Reads whether the legacy group moved only when asked for it. */
  async findById(id: string): Promise<GroupRecord | null> {
    const groups = id === LEGACY_GROUP_ID ? await this.list() : await this.loadStored();
    return groups.find((g) => g.id === id) ?? null;
  }

  /** The group `code` joins, or null. Checks every group, so the time taken doesn't depend on which one matched. */
  async findByInviteCode(code: string): Promise<GroupRecord | null> {
    let found: GroupRecord | null = null;
    for (const group of await this.list()) {
      const groupCode = inviteCodeOf(group);
      if (groupCode && sameCode(groupCode, code) && !found) found = group;
    }
    return found;
  }

  /** Adds a group. Only inside withWriteLock(), after checking its name and code are free. */
  async add(group: GroupRecord): Promise<void> {
    if (!this.lock.holdsWriteLock()) {
      throw new ServerError("Refusing to save the group registry outside withWriteLock(): a concurrent change could be lost");
    }
    const stored = await this.loadStored();
    await this.client.set(envKey(GROUPS), [...stored, validate(group)]);
  }

  /**
   * Saves a changed group record in place. Only inside withWriteLock(). The
   * legacy group is stored the first time it changes, at the front of the list
   * where list() shows it.
   */
  async update(group: GroupRecord): Promise<void> {
    if (!this.lock.holdsWriteLock()) {
      throw new ServerError("Refusing to save the group registry outside withWriteLock(): a concurrent change could be lost");
    }
    const record = validate(group);
    const stored = await this.loadStored();
    const index = stored.findIndex((g) => g.id === record.id);
    if (index >= 0) {
      await this.client.set(envKey(GROUPS), stored.map((g, i) => (i === index ? record : g)));
    } else if (record.id === LEGACY_GROUP_ID) {
      await this.client.set(envKey(GROUPS), [record, ...stored]);
    } else {
      throw new ServerError(`Group ${JSON.stringify(record.id)} isn't in the registry`);
    }
  }

  /** Takes a group out of the registry (#326). Only inside withWriteLock(); never the legacy group. */
  async remove(id: string): Promise<void> {
    if (!this.lock.holdsWriteLock()) {
      throw new ServerError("Refusing to save the group registry outside withWriteLock(): a concurrent change could be lost");
    }
    if (id === LEGACY_GROUP_ID) throw new ServerError("The legacy group can't be removed");
    const stored = await this.loadStored();
    await this.client.set(envKey(GROUPS), stored.filter((g) => g.id !== id));
  }
}
