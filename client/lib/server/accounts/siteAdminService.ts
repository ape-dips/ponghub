import "server-only";

import { currentUser, requireAccountsEnabled, requireSameOrigin } from "@/lib/server/accounts/session";
import { envEntriesOf, isEnvSiteAdmin, isSiteAdmin, parseSiteAdmins } from "@/lib/server/accounts/siteAdmins";
import { AccountStorage, type UserRecord } from "@/lib/server/accounts/storage";
import { MemberService } from "@/lib/server/accounts/members";
import { GroupRegistry } from "@/lib/server/groupRegistry";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from "@/lib/server/errors";

// Managing the site admins stored in Redis (#324), next to the ones in
// PONGHUB_SITE_ADMINS, and the account picker for adding one. Every change
// holds the account lock, like the other account writes.

/** A site admin as the site admins see them. `email` is null for accounts made with GitHub before Better Auth (#268). */
export type SiteAdminView = { userId: string; name: string; email: string | null; fromEnv: boolean };
/** A league in Site > Leagues (#325). `createdAt` is null for the legacy league, older than the registry. */
export type LeagueRow = { id: string; name: string; members: number; createdAt: string | null };
/** An account in the picker. */
export type AccountView = { id: string; name: string; email: string | null };

// Account ids are UUIDs; anything else never reaches a key.
const USER_ID = /^[A-Za-z0-9-]{1,200}$/;
const MAX_ACCOUNTS = 20;

const view = (user: UserRecord, fromEnv: boolean): SiteAdminView => ({
  userId: user.id,
  name: user.name,
  email: user.email ?? null,
  fromEnv,
});

/**
 * The signed-in site admin. Checks run in the order of the other account
 * routes: toggle (404), session (401), same origin for writes (403), role (403).
 */
export async function requireSiteAdmin(request: Request, storage = new AccountStorage()): Promise<UserRecord> {
  requireAccountsEnabled();
  const user = await currentUser(request);
  if (!user) throw new UnauthorizedError("Sign in to manage the site");
  if (request.method !== "GET" && request.method !== "HEAD") requireSameOrigin(request);
  if (!(await isSiteAdmin(user, storage))) throw new ForbiddenError("Only site admins can do that");
  return user;
}

export function parseUserId(body: unknown): string {
  const { userId } = (body ?? {}) as Record<string, unknown>;
  if (typeof userId !== "string" || !userId) throw new BadRequestError("Choose an account");
  return userId;
}

export class SiteAdminService {
  constructor(
    private readonly storage = new AccountStorage(),
    private readonly registry = new GroupRegistry(),
  ) {}

  /** The env admins that have an account, then the stored ones in the order they were added. */
  async list(): Promise<SiteAdminView[]> {
    const fromEnv = await Promise.all([...parseSiteAdmins(process.env.PONGHUB_SITE_ADMINS)].map((entry) => this.envAccount(entry)));
    const stored = await Promise.all((await this.storage.storedSiteAdmins()).map((admin) => this.storage.findUser(admin.userId)));
    const rows = new Map<string, SiteAdminView>();
    for (const user of fromEnv) if (user && !rows.has(user.id)) rows.set(user.id, view(user, true));
    for (const user of stored) if (user && !rows.has(user.id)) rows.set(user.id, view(user, false));
    return [...rows.values()];
  }

  /** Makes an existing account a site admin. Already one (stored or env): nothing changes. */
  add(userId: string, addedBy: string): Promise<SiteAdminView> {
    return this.storage.withWriteLock(async () => {
      const user = await this.findAccount(userId);
      if (await isEnvSiteAdmin(user, this.storage)) return view(user, true);
      const admins = await this.storage.storedSiteAdmins();
      if (!admins.some((a) => a.userId === user.id)) {
        await this.storage.saveStoredSiteAdmins([...admins, { userId: user.id, addedBy, addedAt: new Date().toISOString() }]);
      }
      return view(user, false);
    });
  }

  /**
   * Removes a stored site admin. An env admin with nothing stored is 409 (the
   * server sets them). Removing yourself is allowed only when the env keeps
   * you a site admin, so the site never loses its last one.
   */
  remove(userId: string, caller: UserRecord): Promise<void> {
    return this.storage.withWriteLock(async () => {
      const user = USER_ID.test(userId) ? await this.storage.findUser(userId) : null;
      const admins = await this.storage.storedSiteAdmins();
      const stored = admins.some((a) => a.userId === userId);
      const fromEnv = user !== null && (await isEnvSiteAdmin(user, this.storage));
      if (!stored) {
        if (fromEnv) throw new ConflictError("Set on the server");
        throw new NotFoundError("Not a site admin");
      }
      if (userId === caller.id && !fromEnv) throw new ConflictError("Another site admin has to remove you");
      await this.storage.saveStoredSiteAdmins(admins.filter((a) => a.userId !== userId));
    });
  }

  /**
   * Whether deleting `user` would leave the site without a site admin: they
   * are one, nobody else is stored, and the env lists nobody but them.
   */
  async isLastSiteAdmin(user: UserRecord): Promise<boolean> {
    if (!(await isSiteAdmin(user, this.storage))) return false;
    if ((await this.storage.storedSiteAdmins()).some((a) => a.userId !== user.id)) return false;
    const own = new Set(await envEntriesOf(user, this.storage));
    return [...parseSiteAdmins(process.env.PONGHUB_SITE_ADMINS)].every((entry) => own.has(entry));
  }

  /** Every league, the legacy one first, with how many accounts are in it. */
  async leagues(): Promise<LeagueRow[]> {
    const members = new MemberService(this.storage);
    return Promise.all(
      (await this.registry.list()).map(async (group) => ({
        id: group.id,
        name: group.name,
        members: (await members.list(group.id)).length,
        createdAt: group.createdAt,
      })),
    );
  }

  /** Accounts whose name or email contains `query` (any case), by name, at most 20. */
  async accounts(query: string): Promise<AccountView[]> {
    const needle = query.trim().toLowerCase();
    const users = await Promise.all((await this.allUserIds()).map((id) => this.storage.findUser(id)));
    return users
      .filter((user): user is UserRecord => user !== null)
      .filter((user) => !needle || user.name.toLowerCase().includes(needle) || (user.email ?? "").includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name, "en"))
      .slice(0, MAX_ACCOUNTS)
      .map((user) => ({ id: user.id, name: user.name, email: user.email ?? null }));
  }

  /** The account index, plus every league's members: accounts from before the index (#324) are in those. */
  private async allUserIds(): Promise<string[]> {
    const members = await Promise.all((await this.registry.list()).map((group) => this.storage.groupMemberIds(group.id)));
    return [...new Set([...(await this.storage.userIds()), ...members.flat()])];
  }

  private async findAccount(userId: string): Promise<UserRecord> {
    const user = USER_ID.test(userId) ? await this.storage.findUser(userId) : null;
    if (!user) throw new NotFoundError("Account not found");
    return user;
  }

  private async envAccount(entry: string): Promise<UserRecord | null> {
    const [kind, id] = entry.split(":");
    return kind === "user" ? this.storage.findUser(id) : this.storage.findUserByGitHubId(id);
  }
}
