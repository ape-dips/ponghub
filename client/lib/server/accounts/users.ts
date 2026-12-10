import "server-only";

import crypto from "node:crypto";
import { AccountStorage, type UserRecord } from "@/lib/server/accounts/storage";
import { MAX_PASSWORD_LENGTH, hashPassword, verifyPassword } from "@/lib/server/accounts/passwords";
import { BadRequestError, ConflictError } from "@/lib/server/errors";

/** What the API shows of a user. Never the password hash or token version. */
export type PublicUser = { id: string; name: string; email: string };

export const MIN_PASSWORD_LENGTH = 8;
const MAX_NAME_LENGTH = 60;
const MAX_EMAIL_LENGTH = 254;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const publicUser = ({ id, name, email }: UserRecord): PublicUser => ({ id, name, email });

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
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (!name) throw new BadRequestError("Enter your name");
  if (name.length > MAX_NAME_LENGTH) throw new BadRequestError(`Names can be at most ${MAX_NAME_LENGTH} characters`);
  return { email, password, name };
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

  /** Creates an account. Hashes before taking the lock, so the lock stays short. */
  async signUp({ email, password, name }: { email: string; password: string; name: string }): Promise<UserRecord> {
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
      };
      await this.storage.saveUser(user);
      return user;
    });
  }

  /** The user when the password is right, otherwise null. Upgrades an outdated hash. */
  async signIn(email: string, password: string): Promise<UserRecord | null> {
    const user = await this.storage.findUserByEmail(email);
    const check = await verifyPassword(password, user?.passwordHash ?? (await decoy()));
    if (!user || !check.ok) return null;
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

  /** Raises the token version, so every session issued before now stops working. */
  async signOutEverywhere(userId: string): Promise<void> {
    await this.storage.withWriteLock(async () => {
      const user = await this.storage.findUser(userId);
      if (user) await this.storage.saveUser({ ...user, tokenVersion: user.tokenVersion + 1 });
    });
  }
}
