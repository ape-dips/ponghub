import "server-only";

import { currentUser, requireAccountsEnabled, requireSameOrigin } from "@/lib/server/accounts/session";
import { MemberService } from "@/lib/server/accounts/members";
import { SiteAdminService } from "@/lib/server/accounts/siteAdminService";
import { isSiteAdmin } from "@/lib/server/accounts/siteAdmins";
import { AccountStorage, type GroupRole, type UserRecord } from "@/lib/server/accounts/storage";
import { GroupRegistry } from "@/lib/server/groupRegistry";
import { PlayerLinkService } from "@/lib/server/accounts/playerLinks";
import { hasPassword } from "@/lib/server/accounts/users";
import { BadRequestError, ConflictError, UnauthorizedError } from "@/lib/server/errors";

// Your own account (#324): what you can download about it, and deleting it.
// Renaming and disconnecting GitHub are in UserService (users.ts).

export type AccountExport = {
  exportedAt: string;
  account: {
    id: string;
    name: string;
    email: string | null;
    github: { id: number; login: string | null } | null;
    createdAt: string;
    siteAdmin: boolean;
  };
  signInMethods: ("password" | "github")[];
  /** Matches come with the account-to-player link (#312). */
  leagues: { id: string; name: string; role: GroupRole }[];
};

/** What the settings pages show of your own account (#325), beyond the session. */
export type AccountOverview = {
  signInMethods: AccountExport["signInMethods"];
  github: { login: string | null } | null;
  /** The ids of the leagues where you're the only admin, so you can't leave them yet. */
  soleAdminOf: string[];
};

const signInMethodsOf = (user: UserRecord): AccountExport["signInMethods"] => [
  ...(hasPassword(user) ? (["password"] as const) : []),
  ...(user.githubId !== undefined ? (["github"] as const) : []),
];

/** The signed-in user. Checks run like the other account routes: toggle (404), session (401), same origin for writes (403). */
export async function requireAccount(request: Request): Promise<UserRecord> {
  requireAccountsEnabled();
  const user = await currentUser(request);
  if (!user) throw new UnauthorizedError("Sign in to manage your account");
  if (request.method !== "GET" && request.method !== "HEAD") requireSameOrigin(request);
  return user;
}

/** Deletes a Better Auth user with their sessions and sign-in methods. */
export type AuthUserDelete = (id: string) => Promise<void>;

// Imported when a Better Auth user is deleted, like the lookup in storage.ts.
const deleteFromBetterAuth: AuthUserDelete = async (id) => (await import("@/lib/server/accounts/betterAuthUsers")).deleteAuthUser(id);

export class SelfService {
  constructor(
    private readonly storage = new AccountStorage(),
    private readonly registry = new GroupRegistry(),
    private readonly deleteAuthUser: AuthUserDelete = deleteFromBetterAuth,
  ) {}

  /** The account as data: never a password hash, token version or invite code. */
  async exportOf(user: UserRecord): Promise<AccountExport> {
    const groups = new Map((await this.registry.list()).map((g) => [g.id, g]));
    const signInMethods = signInMethodsOf(user);
    return {
      exportedAt: new Date().toISOString(),
      account: {
        id: user.id,
        name: user.name,
        email: user.email ?? null,
        github: user.githubId === undefined ? null : { id: user.githubId, login: user.githubLogin ?? null },
        createdAt: user.createdAt,
        siteAdmin: await isSiteAdmin(user, this.storage),
      },
      signInMethods,
      leagues: user.memberships.flatMap(({ groupId, role }) => {
        const group = groups.get(groupId);
        return group ? [{ id: group.id, name: group.name, role }] : [];
      }),
    };
  }

  async overview(user: UserRecord): Promise<AccountOverview> {
    return {
      signInMethods: signInMethodsOf(user),
      github: user.githubId === undefined ? null : { login: user.githubLogin ?? null },
      soleAdminOf: await this.soleAdminOf(user),
    };
  }

  /**
   * Deletes the account once `confirm` is its name. Refused (409) while it's
   * the only admin of a league, or the site's last site admin. A Better Auth
   * user goes first, with every session and sign-in method, then the record in
   * Redis; if that fails, the record is a stale one that pages skip (#364).
   */
  delete(userId: string, confirm: unknown): Promise<void> {
    return this.storage.withWriteLock(async () => {
      const user = await this.storage.findUser(userId);
      if (!user) throw new UnauthorizedError("Sign in to manage your account");
      if (typeof confirm !== "string" || confirm.trim() !== user.name) {
        throw new BadRequestError("Type your account name to confirm");
      }
      await this.keepLeagueAdmins(user);
      if (await new SiteAdminService(this.storage, this.registry).isLastSiteAdmin(user)) {
        throw new ConflictError("Make someone else a site admin first");
      }
      if (user.betterAuth) await this.deleteAuthUser(user.id);
      await this.storage.deleteUser(user);
      // Their players stay in history but leave the Leaderboard (#332).
      await new PlayerLinkService(this.storage).hide(user, user.memberships.map((m) => m.groupId));
    });
  }

  /** The leagues where `user` is an admin and nobody else is. */
  private async soleAdminOf(user: UserRecord): Promise<string[]> {
    const members = new MemberService(this.storage);
    const sole: string[] = [];
    for (const { groupId, role } of user.memberships) {
      if (role !== "admin") continue;
      const others = (await members.list(groupId)).filter((m) => m.userId !== user.id && m.role === "admin");
      if (others.length === 0) sole.push(groupId);
    }
    return sole;
  }

  /** Throws 409 naming the first league where `user` is the only admin. */
  private async keepLeagueAdmins(user: UserRecord): Promise<void> {
    const [groupId] = await this.soleAdminOf(user);
    if (groupId === undefined) return;
    const group = await this.registry.findById(groupId);
    throw new ConflictError(`Make someone else admin of ${group?.name ?? "your league"} first`);
  }
}
