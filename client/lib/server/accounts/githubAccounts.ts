import "server-only";

import crypto from "node:crypto";
import { AccountStorage, type UserRecord } from "@/lib/server/accounts/storage";
import type { GitHubProfile } from "@/lib/server/accounts/github";
import { ConflictError, UnauthorizedError } from "@/lib/server/errors";

// Accounts behind GitHub sign-in (#268). Found by GitHub's numeric id, never by
// login (renamable) or email: an email account with the same address is never
// signed in to, or linked, automatically. Linking happens only from a session.

const MAX_NAME_LENGTH = 60;

export class GitHubAccounts {
  constructor(private readonly storage = new AccountStorage()) {}

  /** The account with this GitHub id, created on the first sign-in. */
  signIn(profile: GitHubProfile): Promise<UserRecord> {
    return this.storage.withWriteLock(async () => {
      const existing = await this.storage.findUserByGitHubId(profile.id);
      if (existing) {
        if (existing.githubLogin === profile.login) return existing;
        const renamed = { ...existing, githubLogin: profile.login };
        await this.storage.saveUser(renamed);
        return renamed;
      }
      const user: UserRecord = {
        id: crypto.randomUUID(),
        name: (profile.name ?? profile.login).slice(0, MAX_NAME_LENGTH),
        githubId: profile.id,
        githubLogin: profile.login,
        tokenVersion: 0,
        createdAt: new Date().toISOString(),
        // Joining a group with an invite code at GitHub sign-up is a follow-up to #262.
        memberships: [],
      };
      await this.storage.saveUser(user);
      return user;
    });
  }

  /** Attaches this GitHub account to a signed-in user, unless it belongs to someone else. */
  link(userId: string, profile: GitHubProfile): Promise<UserRecord> {
    return this.storage.withWriteLock(async () => {
      const user = await this.storage.findUser(userId);
      if (!user) throw new UnauthorizedError("Sign in to link a GitHub account");
      const owner = await this.storage.findUserByGitHubId(profile.id);
      if (owner && owner.id !== user.id) {
        throw new ConflictError("That GitHub account belongs to another PongHub account");
      }
      if (user.githubId !== undefined && user.githubId !== profile.id) {
        throw new ConflictError("This account is already linked to another GitHub account");
      }
      const linked = { ...user, githubId: profile.id, githubLogin: profile.login };
      await this.storage.saveUser(linked);
      return linked;
    });
  }
}
