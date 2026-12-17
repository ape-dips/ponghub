import "server-only";

import crypto from "node:crypto";
import { AccountStorage, type GroupRole, type Membership, type UserRecord } from "@/lib/server/accounts/storage";
import { MAX_PASSWORD_LENGTH, hashPassword, verifyPassword } from "@/lib/server/accounts/passwords";
import { BadRequestError, ConflictError, NotFoundError } from "@/lib/server/errors";
import { PlayerLinkService } from "@/lib/server/accounts/playerLinks";

// What the API shows of a user is GroupService.sessionUser() (lib/server/groupService.ts).

export const MIN_PASSWORD_LENGTH = 8;
const MAX_NAME_LENGTH = 60;
const MAX_EMAIL_LENGTH = 254;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= MAX_EMAIL_LENGTH && EMAIL.test(email) ? email : null;
}

/** Validates a sign-up body, or throws a 400 saying what to fix. */
export function parseSignUp(body: unknown): { email: string; password: string; name: string } {
  const { email: rawEmail, password, name: rawName } = (body ?? {}) as Record<string, unknown>;
  const email = normalizeEmail(rawEmail);
  if (!email) throw new BadRequestError("Enter a valid email address");
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw new BadRequestError(`Passwords need at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new BadRequestError(`Passwords can be at most ${MAX_PASSWORD_LENGTH} characters`);
  }
  return { email, password, name: parseName(rawName) };
}

/** An account name, trimmed, or a 400 saying what to fix. */
export function parseName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) throw new BadRequestError("Enter your name");
  if (name.length > MAX_NAME_LENGTH) throw new BadRequestError(`Names can be at most ${MAX_NAME_LENGTH} characters`);
  return name;
}

// Hashed once, lazily: sign-in checks an unknown email against it, so a wrong
// email takes as long as a wrong password and doesn't reveal who has an account.
let decoyHash: Promise<string> | null = null;
const decoy = () => (decoyHash ??= hashPassword(crypto.randomUUID()));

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
        tokenVersion: 0,
        createdAt: new Date(authUser.createdAt).toISOString(),
        memberships: [],
        betterAuth: true,
      };
      await this.storage.saveUser(user);
      return withEmail(user);
    });
  }

  /** Creates an account. Hashes before taking the lock, so the lock stays short. */
  async signUp(
    { email, password, name }: { email: string; password: string; name: string },
    memberships: Membership[] = [],
  ): Promise<UserRecord> {
    const passwordHash = await hashPassword(password);
    return this.storage.withWriteLock(async () => {
      if (await this.storage.findUserByEmail(email)) {
        throw new ConflictError("An account with that email already exists");
      }
      const user: UserRecord = {
        id: crypto.randomUUID(),
        name,
        email,
        passwordHash,
        tokenVersion: 0,
        createdAt: new Date().toISOString(),
        memberships,
      };
      await this.storage.saveUser(user);
      return user;
    });
  }

  /** The user when the password is right, otherwise null. Upgrades an outdated hash. */
  async signIn(email: string, password: string): Promise<UserRecord | null> {
    const user = await this.storage.findUserByEmail(email);
    const check = await verifyPassword(password, user?.passwordHash ?? (await decoy()));
    // An account made with GitHub has no password; the decoy check above still ran, so it takes as long.
    if (!user?.passwordHash || !check.ok) return null;
    if (!check.needsRehash) return user;
    const passwordHash = await hashPassword(password);
    return this.storage.withWriteLock(async () => {
      const current = await this.storage.findUser(user.id);
      if (!current || current.passwordHash !== user.passwordHash) return current ?? user;
      const upgraded = { ...current, passwordHash };
      await this.storage.saveUser(upgraded);
      return upgraded;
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
      if (!user.passwordHash) throw new ConflictError("GitHub is the only way to sign in to this account");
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

  /** Raises the token version, so every session issued before now stops working. */
  async signOutEverywhere(userId: string): Promise<void> {
    await this.storage.withWriteLock(async () => {
      const user = await this.storage.findUser(userId);
      if (user) await this.storage.saveUser({ ...user, tokenVersion: user.tokenVersion + 1 });
    });
  }
}
