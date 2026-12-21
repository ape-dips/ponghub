import "server-only";

import { currentUser, requireAccountsEnabled, requireSameOrigin } from "@/lib/server/accounts/session";
import { MemberService } from "@/lib/server/accounts/members";
import { SiteAdminService } from "@/lib/server/accounts/siteAdminService";
import { isSiteAdmin } from "@/lib/server/accounts/siteAdmins";
import { AccountStorage, type AuthAccount, type GroupRole, type UserRecord } from "@/lib/server/accounts/storage";
import { GroupRegistry } from "@/lib/server/groupRegistry";
import { PlayerLinkService } from "@/lib/server/accounts/playerLinks";
import { BadRequestError, ConflictError, NotFoundError, UnauthorizedError } from "@/lib/server/errors";

// Your own account (#324): what you can download about it, disconnecting GitHub
// and deleting it. Renaming is in UserService (users.ts).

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

/** Deletes a Better Auth user with their sessions and sign-in methods. */
export type AuthUserDelete = (id: string) => Promise<void>;

// Imported when it's used, like the lookup in storage.ts.
const betterAuthUsers = () => import("@/lib/server/accounts/betterAuthUsers");
const deleteFromBetterAuth: AuthUserDelete = async (id) => (await betterAuthUsers()).deleteAuthUser(id);

export class SelfService {
  constructor(
    private readonly storage = new AccountStorage(),
    private readonly registry = new GroupRegistry(),
    private readonly deleteAuthUser: AuthUserDelete = deleteFromBetterAuth,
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
    };
  }

  /**
   * Disconnects GitHub from the request's signed-in user (#324, #359): 404 when
   * none is connected, 409 when it's their only way to sign in. Better Auth's
   * unlinkAccount removes it.
   */
  async disconnectGitHub(request: Request, user: UserRecord): Promise<void> {
    const accounts = await this.storage.authAccounts(user);
    const github = accounts.find((a) => a.providerId === "github");
    if (!github) throw new NotFoundError("No GitHub account is connected");
    if (accounts.length === 1) throw new ConflictError("GitHub is the only way to sign in to this account");
    await (await betterAuthUsers()).unlinkAuthAccount(request, github.id);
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
