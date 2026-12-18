import "server-only";

import { AccountStorage, type GroupRole, type Membership, type UserRecord } from "@/lib/server/accounts/storage";
import { BadRequestError, ConflictError, NotFoundError } from "@/lib/server/errors";
import { PlayerLinkService } from "@/lib/server/accounts/playerLinks";

// What the API shows of a user is GroupService.sessionUser() (lib/server/groupService.ts).

const MAX_NAME_LENGTH = 60;

/** An account name, trimmed, or a 400 saying what to fix. */
export function parseName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) throw new BadRequestError("Enter your name");
  if (name.length > MAX_NAME_LENGTH) throw new BadRequestError(`Names can be at most ${MAX_NAME_LENGTH} characters`);
  return name;
}

/**
 * Whether the account signs in with a password: every Better Auth user does,
 * since email and password is its only way in until #359 and #360.
 */
export const hasPassword = (user: UserRecord): boolean => user.betterAuth === true;

export class UserService {
  constructor(private readonly storage = new AccountStorage()) {}

  findUser(id: string): Promise<UserRecord | null> {
    return this.storage.findUser(id);
  }

  /**
   * A Better Auth user's record (#354), keyed by Better Auth's id and made empty
   * (no memberships) when there is none: when Better Auth creates the user, or
   * for a user whose record is gone because Redis was reset and Postgres wasn't.
   * The email is Better Auth's, never stored here.
   */
  async ensureBetterAuthUser(authUser: { id: string; name: string; email: string; createdAt: Date }): Promise<UserRecord> {
    const withEmail = (user: UserRecord): UserRecord => ({ ...user, email: authUser.email });
    const existing = await this.storage.findRecord(authUser.id);
    if (existing) return withEmail(existing);
    return this.storage.withWriteLock(async () => {
      const current = await this.storage.findRecord(authUser.id);
      if (current) return withEmail(current);
      const user: UserRecord = {
        id: authUser.id,
        name: authUser.name,
        createdAt: new Date(authUser.createdAt).toISOString(),
        memberships: [],
        betterAuth: true,
      };
      await this.storage.saveUser(user);
      return withEmail(user);
    });
  }

  /**
   * Puts the user in a group with `role`, unless they're already in it: then
   * their role stays as it is. Returns the membership they end up with.
   */
  async addMembership(userId: string, groupId: string, role: GroupRole): Promise<Membership> {
    return this.storage.withWriteLock(async () => {
      const user = await this.storage.findUser(userId);
      if (!user) throw new NotFoundError("Account not found");
      const existing = user.memberships.find((m) => m.groupId === groupId);
      if (existing) return existing;
      const membership = { groupId, role };
      await this.storage.saveUser({ ...user, memberships: [...user.memberships, membership] });
      return membership;
    });
  }

  /** Changes the account's name (#324), and its linked players' in every league (#332). */
  rename(userId: string, name: string): Promise<UserRecord> {
    return this.change(userId, async (user) => {
      const renamed = { ...user, name };
      await this.storage.saveUser(renamed);
      await new PlayerLinkService(this.storage).rename(renamed);
      return renamed;
    });
  }

  /** Disconnects GitHub (#324), unless it's the only way to sign in: an account without a password. */
  disconnectGitHub(userId: string): Promise<UserRecord> {
    return this.change(userId, async (user) => {
      if (user.githubId === undefined) throw new NotFoundError("No GitHub account is connected");
      if (!hasPassword(user)) throw new ConflictError("GitHub is the only way to sign in to this account");
      return this.storage.removeGitHub(user);
    });
  }

  private change(userId: string, apply: (user: UserRecord) => Promise<UserRecord>): Promise<UserRecord> {
    return this.storage.withWriteLock(async () => {
      const user = await this.storage.findUser(userId);
      if (!user) throw new NotFoundError("Account not found");
      return apply(user);
    });
  }

}
