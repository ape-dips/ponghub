import "server-only";

import { UpstashRedisClient, type RedisClient } from "@/lib/server/redis-client";
import { KvStorage, envKey } from "@/lib/server/storage";
import { ServerError } from "@/lib/server/errors";
import type { GroupRole } from "@/lib/permissions";

// Accounts live outside any group (#257): one user can belong to several groups.
// Keys (after the environment prefix):
//   auth:user:<id>      the user record. For a Better Auth user (#354) the id is
//                       Better Auth's, and Postgres has its email (betterAuth: true)
//   auth:email:<email>  the id of the user with that (normalized) email
//   auth:github:<id>    the id of the user with that numeric GitHub id (#268)
//   auth:group-members:<groupId>
//                       the ids of the group's members, in the order they joined (#264);
//                       saveUser() keeps it in step with the users' memberships
//   auth:users          the ids of every account, oldest first (#324), for the
//                       site admins' account picker; saveUser() adds to it
//   auth:site-admins    the site admins made in the UI (#324), as StoredSiteAdmin;
//                       PONGHUB_SITE_ADMINS lists the ones that always exist
//   auth:lock:writes    every account write holds it, so a uniqueness check and
//                       the save after it can't interleave with another sign-up

export type UserRecord = {
  id: string;
  name: string;
  /** Trimmed and lowercased. Accounts made with GitHub have none (#268). */
  email?: string;
  /** A PHC string from lib/server/accounts/passwords.ts. Accounts made with GitHub have none. */
  passwordHash?: string;
  /** GitHub's numeric user id, which never changes (#268). */
  githubId?: number;
  /** The GitHub login at the last sign-in. Only for display: logins can be renamed. */
  githubLogin?: string;
  /** Sessions carry it; raising it signs the user out everywhere. */
  tokenVersion: number;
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

/**
 * What AccountStorage asks Better Auth's Postgres: a user's email by id (null when
 * Postgres has no such user), and which of several ids still have a user.
 */
export type AuthUserLookup = {
  find: (id: string) => Promise<{ email: string } | null>;
  existing: (ids: string[]) => Promise<Set<string>>;
};

// Imported when a Better Auth record is read, so code that never meets one (the
// unit tests, the hand-written sign-in) doesn't load Better Auth.
const betterAuthUsers = () => import("@/lib/server/accounts/betterAuthUsers");
const inBetterAuth: AuthUserLookup = {
  find: async (id) => (await betterAuthUsers()).findAuthUser(id),
  existing: async (ids) => (await betterAuthUsers()).existingAuthUserIds(ids),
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
const emailKey = (email: string) => envKey(`auth:email:${email}`);
const githubKey = (githubId: number) => envKey(`auth:github:${githubId}`);
const groupMembersKey = (groupId: string) => envKey(`auth:group-members:${groupId}`);
const USERS = envKey("auth:users");
const SITE_ADMINS = envKey("auth:site-admins");
const failuresKey = (email: string) => envKey(`signin-failures:${email}`);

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

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const id = await this.client.getValue<string>(emailKey(email));
    return id ? this.findUser(id) : null;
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
   * Saves the user, its email index and the member index of every group it
   * joined, left or changed role in since it was last saved. Only inside withWriteLock().
   * An index it writes loses the ids whose Better Auth user is gone (#375).
   */
  async saveUser(user: UserRecord): Promise<void> {
    this.requireLock();
    const before = new Map((await this.findRecord(user.id))?.memberships.map((m) => [m.groupId, m.role]) ?? []);
    const after = new Map(user.memberships.map((m) => [m.groupId, m.role]));
    await this.client.setValue(userKey(user.id), stored(user));
    // A Better Auth user's email is Better Auth's: the hand-written sign-in mustn't find it.
    if (user.email && !user.betterAuth) await this.client.setValue(emailKey(user.email), user.id);
    if (user.githubId !== undefined) await this.client.setValue(githubKey(user.githubId), user.id);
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
   * Deletes the account: its record, email and GitHub indexes, its place in
   * every group's member index, the account index and the stored site admins.
   * Only inside withWriteLock().
   */
  async deleteUser(user: UserRecord): Promise<void> {
    await this.saveUser({ ...user, memberships: [] });
    await this.removeGitHubIndex(user);
    if (user.email && !user.betterAuth) await this.client.deleteKey(emailKey(user.email));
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

  /** Disconnects GitHub (#324): the user without it, and no index pointing at them. Only inside withWriteLock(). */
  async removeGitHub(user: UserRecord): Promise<UserRecord> {
    const rest = { ...user };
    delete rest.githubId;
    delete rest.githubLogin;
    await this.saveUser(rest);
    await this.removeGitHubIndex(user);
    return rest;
  }

  private async removeGitHubIndex(user: UserRecord): Promise<void> {
    this.requireLock();
    if (user.githubId === undefined) return;
    // Only if it still points here: the index is how GitHub sign-in finds the account.
    if ((await this.client.getValue<string>(githubKey(user.githubId))) === user.id) await this.client.deleteKey(githubKey(user.githubId));
  }

  /**
   * `ids` without those of Better Auth users Postgres no longer has (#364's
   * consistency rule 4), in one query. Hand-written accounts (no `betterAuth`
   * marker, until #356), ids with no record and `keep` (the user being saved) always stay.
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
      throw new ServerError("Refusing to save an account outside withWriteLock(): a concurrent sign-up could be lost");
    }
  }

  async findUserByGitHubId(githubId: number): Promise<UserRecord | null> {
    const id = await this.client.getValue<string>(githubKey(githubId));
    return id ? this.findUser(id) : null;
  }

  /** Wrong passwords for `email` in its current window, and the ms until it ends. */
  signInFailures(email: string): Promise<{ count: number; msLeft: number }> {
    return this.client.readCounter(failuresKey(email));
  }

  recordSignInFailure(email: string, windowMs: number): Promise<number> {
    return this.client.countHit(failuresKey(email), windowMs);
  }

  clearSignInFailures(email: string): Promise<void> {
    return this.client.deleteKey(failuresKey(email));
  }
}
