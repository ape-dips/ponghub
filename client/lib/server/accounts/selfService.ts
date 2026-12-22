import "server-only";

import { currentUser, requireAccountsEnabled, requireSameOrigin } from "@/lib/server/accounts/session";
import { MemberService } from "@/lib/server/accounts/members";
import { SiteAdminService } from "@/lib/server/accounts/siteAdminService";
import { isSiteAdmin } from "@/lib/server/accounts/siteAdmins";
import { AccountStorage, type AuthAccount, type GroupRole, type UserRecord } from "@/lib/server/accounts/storage";
import { GroupRegistry } from "@/lib/server/groupRegistry";
import { PlayerLinkService } from "@/lib/server/accounts/playerLinks";
import { ConflictError, UnauthorizedError } from "@/lib/server/errors";

// Your own account (#324): what you can download about it, and our part of
// deleting it, which is Better Auth's deleteUser (#433, betterAuthDeletion.ts).
// Renaming is in UserService (users.ts). Your sign-in methods (#361) are Better
// Auth's own endpoints (list-accounts, link-social, unlink-account).

export type AccountExport = {
  exportedAt: string;
  account: {
    id: string;
    name: string;
    email: string | null;
    /** The numeric id of the GitHub account it signs in with (#359). */
    github: { id: number } | null;
    createdAt: string;
    siteAdmin: boolean;
  };
  signInMethods: ("password" | "google" | "microsoft" | "github")[];
  /** Matches come with the account-to-player link (#312). */
  leagues: { id: string; name: string; role: GroupRole }[];
};

/** What the settings pages show of your own account (#325), beyond the session. */
export type AccountOverview = {
  signInMethods: AccountExport["signInMethods"];
  /** The login of the connected GitHub account (#392), or null: none connected, or GitHub didn't answer. */
  githubLogin: string | null;
  /** The ids of the leagues where you're the only admin, so you can't leave them yet. */
  soleAdminOf: string[];
  /**
   * Until when this session may disconnect a sign-in method (#438), or delete an
   * account without a password: Better Auth's freshAge after it signed in. Null
   * when Better Auth doesn't check.
   */
  freshUntil: string | null;
};

/** Better Auth's names for the sign-in methods we show (#359, #360): "credential" is email and password. */
const METHODS = { credential: "password", google: "google", microsoft: "microsoft", github: "github" } as const;
type Method = AccountExport["signInMethods"][number];

const methodsOf = (accounts: AuthAccount[]): Method[] =>
  (["password", "google", "microsoft", "github"] as const).filter((method) =>
    accounts.some((a) => METHODS[a.providerId as keyof typeof METHODS] === method),
  );

/** The signed-in user. Checks run like the other account routes: toggle (404), session (401), same origin for writes (403). */
export async function requireAccount(request: Request): Promise<UserRecord> {
  requireAccountsEnabled();
  const user = await currentUser(request);
  if (!user) throw new UnauthorizedError("Sign in to manage your account");
  if (request.method !== "GET" && request.method !== "HEAD") requireSameOrigin(request);
  return user;
}

// Imported when it's used, like the lookup in storage.ts.
const betterAuthUsers = () => import("@/lib/server/accounts/betterAuthUsers");

export class SelfService {
  constructor(
    private readonly storage = new AccountStorage(),
    private readonly registry = new GroupRegistry(),
  ) {}

  /** The account as data: never a password hash, token version or invite code. */
  async exportOf(user: UserRecord): Promise<AccountExport> {
    const groups = new Map((await this.registry.list()).map((g) => [g.id, g]));
    const accounts = await this.storage.authAccounts(user);
    const github = accounts.find((a) => a.providerId === "github");
    return {
      exportedAt: new Date().toISOString(),
      account: {
        id: user.id,
        name: user.name,
        email: user.email ?? null,
        github: github ? { id: Number(github.accountId) } : null,
        createdAt: user.createdAt,
        siteAdmin: await isSiteAdmin(user, this.storage),
      },
      signInMethods: methodsOf(accounts),
      leagues: user.memberships.flatMap(({ groupId, role }) => {
        const group = groups.get(groupId);
        return group ? [{ id: group.id, name: group.name, role }] : [];
      }),
    };
  }

  async overview(request: Request, user: UserRecord): Promise<AccountOverview> {
    const accounts = await this.storage.authAccounts(user);
    const github = accounts.find((a) => a.providerId === "github");
    return {
      signInMethods: methodsOf(accounts),
      githubLogin: github ? await (await betterAuthUsers()).githubLoginOf(request, github.id) : null,
      soleAdminOf: await this.soleAdminOf(user),
      freshUntil: await (await betterAuthUsers()).sessionFreshUntil(request),
    };
  }

  /**
   * Throws 409 while the account is the only admin of a league, or the site's
   * last site admin: Better Auth's beforeDelete (#433), so nothing is deleted.
   */
  refuseDeletion(userId: string): Promise<void> {
    return this.storage.withWriteLock(async () => {
      const user = await this.storage.findUser(userId);
      if (!user) return;
      await this.keepLeagueAdmins(user);
      if (await new SiteAdminService(this.storage, this.registry).isLastSiteAdmin(user)) {
        throw new ConflictError("Make someone else a site admin first");
      }
    });
  }

  /**
   * Better Auth's afterDelete (#433): its user, sessions and sign-in methods are
   * gone, so the record in Redis goes too, with every membership and its place in
   * the stored site admins, all under the account lock. If this fails, the record
   * is a stale one that pages skip (#364).
   */
  cleanUpDeleted(userId: string): Promise<void> {
    return this.storage.withWriteLock(async () => {
      // The stored record: findUser() is null once Better Auth's user is gone.
      const user = await this.storage.findRecord(userId);
      if (!user) return;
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
