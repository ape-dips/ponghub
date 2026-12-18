import "server-only";

import { AccountStorage, type UserRecord } from "@/lib/server/accounts/storage";
import type { GitHubProfile } from "@/lib/server/accounts/github";
import { ConflictError, UnauthorizedError } from "@/lib/server/errors";

// GitHub accounts linked to PongHub accounts (#268), by GitHub's numeric id, never
// by login (renamable) or email: linking happens only from a session. Signing in
// with GitHub is gone with the hand-written sessions (#356) until Better Auth's
// GitHub provider brings it back (#359).

export class GitHubAccounts {
  constructor(private readonly storage = new AccountStorage()) {}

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
