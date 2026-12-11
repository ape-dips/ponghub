import "server-only";

import { UpstashRedisClient, type RedisClient } from "@/lib/server/redis-client";
import { KvStorage, envKey } from "@/lib/server/storage";
import { ServerError } from "@/lib/server/errors";
import type { GroupRole } from "@/lib/permissions";

// Accounts live outside any group (#257): one user can belong to several groups.
// Keys (after the environment prefix):
//   auth:user:<id>      the user record
//   auth:email:<email>  the id of the user with that (normalized) email
//   auth:github:<id>    the id of the user with that numeric GitHub id (#268)
//   auth:group-members:<groupId>
//                       the ids of the group's members, in the order they joined (#264);
//                       saveUser() keeps it in step with the users' memberships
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
};

export type { GroupRole };
export type Membership = { groupId: string; role: GroupRole };

const userKey = (id: string) => envKey(`auth:user:${id}`);
const emailKey = (email: string) => envKey(`auth:email:${email}`);
const githubKey = (githubId: number) => envKey(`auth:github:${githubId}`);
const groupMembersKey = (groupId: string) => envKey(`auth:group-members:${groupId}`);
const failuresKey = (email: string) => envKey(`signin-failures:${email}`);

export class AccountStorage {
  private readonly client: RedisClient;
  // KvStorage's lock under the "auth:" namespace: its key is auth:lock:writes.
  private readonly lock: KvStorage;

  constructor(client: RedisClient = new UpstashRedisClient()) {
    this.client = client;
    this.lock = new KvStorage(client, { namespace: "auth:" });
  }

  withWriteLock<T>(write: () => Promise<T>): Promise<T> {
    return this.lock.withWriteLock(write);
  }

  async findUser(id: string): Promise<UserRecord | null> {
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

  /**
   * Saves the user, its email index and the member index of every group it
   * joined or left since it was last saved. Only inside withWriteLock().
   */
  async saveUser(user: UserRecord): Promise<void> {
    if (!this.lock.holdsWriteLock()) {
      throw new ServerError("Refusing to save an account outside withWriteLock(): a concurrent sign-up could be lost");
    }
    const before = new Set((await this.findUser(user.id))?.memberships.map((m) => m.groupId) ?? []);
    const after = new Set(user.memberships.map((m) => m.groupId));
    await this.client.setValue(userKey(user.id), user);
    if (user.email) await this.client.setValue(emailKey(user.email), user.id);
    if (user.githubId !== undefined) await this.client.setValue(githubKey(user.githubId), user.id);
    for (const groupId of after) {
      if (before.has(groupId)) continue;
      const ids = await this.groupMemberIds(groupId);
      if (!ids.includes(user.id)) await this.client.setValue(groupMembersKey(groupId), [...ids, user.id]);
    }
    for (const groupId of before) {
      if (after.has(groupId)) continue;
      const ids = await this.groupMemberIds(groupId);
      await this.client.setValue(groupMembersKey(groupId), ids.filter((id) => id !== user.id));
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
