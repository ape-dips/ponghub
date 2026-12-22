import "server-only";

import { UpstashRedisClient, type RedisClient } from "@/lib/server/redis-client";
import { KvStorage, envKey } from "@/lib/server/storage";
import { ServerError } from "@/lib/server/errors";
import type { GroupRole } from "@/lib/permissions";

// Accounts live outside any group (#257): one user can belong to several groups.
// Keys (after the environment prefix):
//   auth:user:<id>      the user record. For a Better Auth user (#354) the id is
//                       Better Auth's, and Postgres has its email (betterAuth: true)
//   auth:group-members:<groupId>
//                       the ids of the group's members, in the order they joined (#264);
//                       saveUser() keeps it in step with the users' memberships
//   auth:users          the ids of every account, oldest first (#324), for the
//                       site admins' account picker; saveUser() adds to it
//   auth:site-admins    the site admins made in the UI (#324), as StoredSiteAdmin;
//                       PONGHUB_SITE_ADMINS lists the ones that always exist
//   auth:lock:writes    every account write holds it, so a uniqueness check and
//                       the save after it can't interleave with another write
//
// Records from the hand-written sign-in (before #356) may still have
// passwordHash and tokenVersion, and an auth:email:<email> index; nothing reads them.
// Nor githubId, githubLogin and an auth:github:<id> index (#268): a GitHub account
// is Better Auth's since #359, in its account table.

export type UserRecord = {
  id: string;
  name: string;
  /**
   * Better Auth's, added by findUser(), never stored for a Better Auth user.
   * Accounts made with GitHub before Better Auth (#268) have none.
   */
  email?: string;
  createdAt: string;
  /** The groups the user belongs to (#262). Records from before groups load with none. */
  memberships: Membership[];
  /**
   * A Better Auth user's record (#354): the user, email included, is in Better
   * Auth's Postgres under the same id. The stored record has no email; findUser()
   * adds it, and finds nothing once Postgres has no such user.
   */
  betterAuth?: true;
};

/** A sign-in method in Better Auth's account table (#359): "credential" (email and password) or "github". */
export type AuthAccount = { id: string; providerId: string; accountId: string };

/**
 * What AccountStorage asks Better Auth's Postgres: a user's email by id (null when
 * Postgres has no such user), which of several ids still have a user, a user's
 * sign-in methods, and who signs in with a provider's account.
 */
export type AuthUserLookup = {
  find: (id: string) => Promise<{ email: string } | null>;
  existing: (ids: string[]) => Promise<Set<string>>;
  accounts: (id: string) => Promise<AuthAccount[]>;
  ownerOf: (providerId: string, accountId: string) => Promise<string | null>;
};

// Imported when a Better Auth record is read, so code that never meets one (the
// unit tests) doesn't load Better Auth.
const betterAuthUsers = () => import("@/lib/server/accounts/betterAuthUsers");
const inBetterAuth: AuthUserLookup = {
  find: async (id) => (await betterAuthUsers()).findAuthUser(id),
  existing: async (ids) => (await betterAuthUsers()).existingAuthUserIds(ids),
  accounts: async (id) => (await betterAuthUsers()).authAccountsOf(id),
  ownerOf: async (providerId, accountId) => (await betterAuthUsers()).userIdOfAuthAccount(providerId, accountId),
};

/** A site admin made from the UI (#324): who made them one, and when. */
export type StoredSiteAdmin = { userId: string; addedBy: string; addedAt: string };

export type { GroupRole };
/**
 * `playerId` is the league's player linked to the account (#332, lib/server/accounts/playerLinks.ts).
 * `createdForAccount` (#343): that player was made for the account, at join or by Create player, so
 * changing player deletes it; missing for an older player linked to it, and for links from before #343.
 */
export type Membership = { groupId: string; role: GroupRole; playerId?: number; createdForAccount?: true };

/** What saveUser() stores: a Better Auth user's record without the email findUser() added. */
function stored(user: UserRecord): UserRecord {
  if (!user.betterAuth) return user;
  const rest = { ...user };
  delete rest.email;
  return rest;
}

const userKey = (id: string) => envKey(`auth:user:${id}`);
const groupMembersKey = (groupId: string) => envKey(`auth:group-members:${groupId}`);
const USERS = envKey("auth:users");
const SITE_ADMINS = envKey("auth:site-admins");

export class AccountStorage {
  private readonly client: RedisClient;
  // KvStorage's lock under the "auth:" namespace: its key is auth:lock:writes.
  private readonly lock: KvStorage;

  constructor(
    client: RedisClient = new UpstashRedisClient(),
    private readonly authUsers: AuthUserLookup = inBetterAuth,
  ) {
    this.client = client;
    this.lock = new KvStorage(client, { namespace: "auth:" });
  }

  withWriteLock<T>(write: () => Promise<T>): Promise<T> {
    return this.lock.withWriteLock(write);
  }

  /** Takes the account lock until release() (KvStorage.holdWriteLock): for deleting an account (#448, deletionLock.ts). */
  holdWriteLock(): Promise<() => Promise<void>> {
    return this.lock.holdWriteLock();
  }

  /**
   * The user, or null. A Better Auth user's record comes with its email from
   * Postgres, and is null when Postgres has no such user any more (#364's
   * consistency rules): member lists, counts and the site admin pages skip it.
   */
  async findUser(id: string): Promise<UserRecord | null> {
    const user = await this.findRecord(id);
    if (!user?.betterAuth) return user;
    const found = await this.authUsers.find(id);
    return found && { ...user, email: found.email };
  }

  /** The record as stored, without asking Better Auth whether its user still exists. */
  async findRecord(id: string): Promise<UserRecord | null> {
    const user = await this.client.getValue<UserRecord>(userKey(id));
    return user && { ...user, memberships: Array.isArray(user.memberships) ? user.memberships : [] };
  }

  /** The ids of a group's members, in the order they joined. */
  async groupMemberIds(groupId: string): Promise<string[]> {
    const ids = await this.client.getValue<string[]>(groupMembersKey(groupId));
    return Array.isArray(ids) ? ids : [];
  }

  /** Every account's id, oldest first. Accounts saved before the index (#324) join it with their next save. */
  async userIds(): Promise<string[]> {
    const ids = await this.client.getValue<string[]>(USERS);
    return Array.isArray(ids) ? ids : [];
  }

  async storedSiteAdmins(): Promise<StoredSiteAdmin[]> {
    const admins = await this.client.getValue<StoredSiteAdmin[]>(SITE_ADMINS);
    return Array.isArray(admins) ? admins : [];
  }

  /** Saves them without any whose Better Auth user is gone (#375). Only inside withWriteLock(). */
  async saveStoredSiteAdmins(admins: StoredSiteAdmin[]): Promise<void> {
    this.requireLock();
    const live = new Set(await this.withoutStale(admins.map((a) => a.userId)));
    await this.client.setValue(SITE_ADMINS, admins.filter((a) => live.has(a.userId)));
  }

  /**
   * Saves the user and the member index of every group it
   * joined, left or changed role in since it was last saved. Only inside withWriteLock().
   * An index it writes loses the ids whose Better Auth user is gone (#375).
   */
  async saveUser(user: UserRecord): Promise<void> {
    this.requireLock();
    const before = new Map((await this.findRecord(user.id))?.memberships.map((m) => [m.groupId, m.role]) ?? []);
    const after = new Map(user.memberships.map((m) => [m.groupId, m.role]));
    await this.client.setValue(userKey(user.id), stored(user));
    const ids = await this.userIds();
    if (!ids.includes(user.id)) await this.client.setValue(USERS, [...(await this.withoutStale(ids)), user.id]);
    for (const groupId of new Set([...before.keys(), ...after.keys()])) {
      if (before.get(groupId) === after.get(groupId)) continue;
      const ids = await this.withoutStale(await this.groupMemberIds(groupId), user.id);
      // Joining adds the user at the end; a role change keeps their place.
      const next = !after.has(groupId) ? ids.filter((id) => id !== user.id) : ids.includes(user.id) ? ids : [...ids, user.id];
      await this.client.setValue(groupMembersKey(groupId), next);
    }
  }

  /**
   * Deletes the account's record in Redis: the record, its place in
   * every group's member index, the account index and the stored site admins.
   * Only inside withWriteLock().
   */
  async deleteUser(user: UserRecord): Promise<void> {
    await this.saveUser({ ...user, memberships: [] });
    await this.client.setValue(USERS, await this.withoutStale((await this.userIds()).filter((id) => id !== user.id)));
    const admins = await this.storedSiteAdmins();
    if (admins.some((a) => a.userId === user.id)) await this.saveStoredSiteAdmins(admins.filter((a) => a.userId !== user.id));
    await this.client.deleteKey(userKey(user.id));
  }

  /** Deletes a group's member index (#326), once none of its members has it any more. Only inside withWriteLock(). */
  async deleteGroupMemberIndex(groupId: string): Promise<void> {
    this.requireLock();
    await this.client.deleteKey(groupMembersKey(groupId));
  }

  /**
   * `ids` without those of Better Auth users Postgres no longer has (#364's
   * consistency rule 4), in one query. Hand-written accounts (no `betterAuth`
   * marker, from before #356), ids with no record and `keep` (the user being saved) always stay.
   */
  private async withoutStale(ids: string[], keep?: string): Promise<string[]> {
    const records = await Promise.all(ids.map((id) => (id === keep ? null : this.findRecord(id))));
    const betterAuth = ids.filter((_, i) => records[i]?.betterAuth);
    if (betterAuth.length === 0) return ids;
    const existing = await this.authUsers.existing(betterAuth);
    return ids.filter((id, i) => !records[i]?.betterAuth || existing.has(id));
  }

  private requireLock(): void {
    if (!this.lock.holdsWriteLock()) {
      throw new ServerError("Refusing to save an account outside withWriteLock(): a concurrent write could be lost");
    }
  }

  /**
   * The user's sign-in methods in Better Auth (#359). None for an account from
   * before Better Auth, which has no Better Auth user.
   */
  async authAccounts(user: Pick<UserRecord, "id" | "betterAuth">): Promise<AuthAccount[]> {
    return user.betterAuth ? this.authUsers.accounts(user.id) : [];
  }

  /** The user who signs in with this numeric GitHub id (#359), or null. */
  async findUserByGitHubId(githubId: string): Promise<UserRecord | null> {
    const id = await this.authUsers.ownerOf("github", githubId);
    return id ? this.findUser(id) : null;
  }
}
