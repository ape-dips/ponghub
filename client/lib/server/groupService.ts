import "server-only";

import { DEFAULT_MMR_CONFIG } from "@/lib/config";
import { GroupRegistry, inviteCodeOf, leagueNamed, newGroupId, newInviteCode, type GroupRecord } from "@/lib/server/groupRegistry";
import { LEGACY_GROUP_ID, groupRef } from "@/lib/server/groups";
import { MemberService } from "@/lib/server/accounts/members";
import { PlayerLinkService } from "@/lib/server/accounts/playerLinks";
import { withWriteLock } from "@/lib/server/services/factory";
import { UserService } from "@/lib/server/accounts/users";
import { InviteAttempts } from "@/lib/server/accounts/limits";
import { isSiteAdmin } from "@/lib/server/accounts/siteAdmins";
import type { GroupRole, UserRecord } from "@/lib/server/accounts/storage";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, TooManyRequestsError } from "@/lib/server/errors";
import type { Season } from "@/lib/types";

// Creating and joining leagues (#262, #323), and what a session shows of them.
// Server code calls a league a group; the API and the UI say league.

/** A league as its members see it, by id (#323): never its invite code or key prefix. */
/** `playerId` (#312): the league player the account plays as, left out while it has none. Only the session shows it. */
export type MembershipView = { leagueId: string; name: string; role: GroupRole; playerId?: number };
/**
 * What the API shows of a user. Never a password hash, token version or invite
 * code. `email` is null for accounts made with GitHub (#268).
 */
export type SessionUser = { id: string; name: string; email: string | null; siteAdmin: boolean; memberships: MembershipView[] };
/**
 * A league's invite code as its admins see it. `sharedCode` says it's
 * PONGHUB_SHARED_SECRET: the legacy league before it has a code of its own.
 */
export type InviteView = { inviteCode: string | null; sharedCode: boolean };
/** A new league as its creator sees it, invite code included: they're its admin, and share the code. */
export type CreatedLeague = Pick<GroupRecord, "id" | "name" | "inviteCode" | "createdAt">;

const view = (group: GroupRecord, role: GroupRole): MembershipView => ({
  leagueId: group.id,
  name: group.name,
  role,
});

export class GroupService {
  constructor(
    private readonly registry = new GroupRegistry(),
    private readonly users = new UserService(),
    private readonly attempts = new InviteAttempts(),
  ) {}

  async sessionUser(user: UserRecord): Promise<SessionUser> {
    const groups = new Map((await this.registry.list()).map((g) => [g.id, g]));
    const memberships = user.memberships.flatMap(({ groupId, role, playerId }) => {
      const group = groups.get(groupId);
      return group ? [{ ...view(group, role), ...(playerId === undefined ? {} : { playerId }) }] : [];
    });
    return { id: user.id, name: user.name, email: user.email ?? null, siteAdmin: await isSiteAdmin(user), memberships };
  }

  /**
   * Creates a league with its own season 1 and makes `creator` its admin. Holds
   * the registry's lock throughout, so two leagues can't take the same name
   * (ignoring case), and the new league's own lock while starting its season.
   */
  async create(creator: UserRecord, { name }: { name: string }): Promise<CreatedLeague> {
    if (!(await isSiteAdmin(creator))) throw new ForbiddenError("Only site admins can create leagues");
    const group = await this.registry.withWriteLock(async () => {
      const groups = await this.registry.list();
      const taken = leagueNamed(groups, name);
      if (taken) throw new BadRequestError(`There's already a league called ${taken.name}`);
      const ids = new Set(groups.map((g) => g.id));
      let id = newGroupId();
      while (ids.has(id)) id = newGroupId();
      const inviteCode = unusedInviteCode(groups);

      const ref = groupRef(id);
      const createdAt = new Date().toISOString();
      const record: GroupRecord = { ...ref, name, inviteCode, createdAt };
      await withWriteLock(async ({ storage }) => storage.saveSeasons([firstSeason(createdAt)]), ref);
      await this.registry.add(record);
      return record;
    });
    await this.users.addMembership(creator.id, group.id, "admin");
    return { id: group.id, name: group.name, inviteCode: group.inviteCode, createdAt: group.createdAt };
  }

  /**
   * The league an invite code joins. Wrong codes count against the IP and the
   * user (when signed in); at the limit even a right code is refused, so a
   * blocked caller learns nothing from its guesses.
   */
  async checkInviteCode(rawCode: unknown, ip: string, userId?: string): Promise<GroupRecord> {
    const code = typeof rawCode === "string" ? rawCode.trim() : "";
    if (!code) throw new BadRequestError("Wrong invite code");
    const waitMs = await this.attempts.blockedFor(ip, userId);
    if (waitMs > 0) throw new TooManyRequestsError("wrong invite codes", waitMs);
    const group = await this.registry.findByInviteCode(code);
    if (!group) {
      await this.attempts.failed(ip, userId);
      throw new BadRequestError("Wrong invite code");
    }
    return group;
  }

  inviteOf(group: GroupRecord): InviteView {
    const inviteCode = inviteCodeOf(group);
    return { inviteCode, sharedCode: inviteCode !== null && group.inviteCode === null };
  }

  /**
   * Gives the league a new random invite code, so the old one joins nothing.
   * The legacy league's record is stored for the first time, after which the
   * shared code no longer joins it.
   */
  async rotateInvite(groupId: string): Promise<InviteView> {
    return this.registry.withWriteLock(async () => {
      const groups = await this.registry.list();
      const group = groups.find((g) => g.id === groupId);
      if (!group) throw new NotFoundError("League not found");
      const updated = { ...group, inviteCode: unusedInviteCode(groups) };
      await this.registry.update(updated);
      return this.inviteOf(updated);
    });
  }

  /**
   * Renames a league (#326). Its id, invite code and data stay. Another league
   * can't have the name (ignoring case); the league's own name may change case.
   */
  async rename(groupId: string, { name }: { name: string }): Promise<{ id: string; name: string }> {
    return this.registry.withWriteLock(async () => {
      const groups = await this.registry.list();
      const group = groups.find((g) => g.id === groupId);
      if (!group) throw new NotFoundError("League not found");
      const taken = leagueNamed(groups.filter((g) => g.id !== groupId), name);
      if (taken) throw new BadRequestError(`There's already a league called ${taken.name}`);
      await this.registry.update({ ...group, name });
      return { id: group.id, name };
    });
  }

  /**
   * Deletes a league for good (#326) once `confirm` is its name: its record,
   * then its seasons, matches, players and tournaments, then every membership.
   * Never the legacy league. The caller checks the user is a site admin.
   */
  async delete(groupId: string, confirm: unknown): Promise<void> {
    const group = await this.registry.withWriteLock(async () => {
      const found = await this.registry.findById(groupId);
      if (!found) throw new NotFoundError("League not found");
      if (found.id === LEGACY_GROUP_ID) throw new ConflictError(`${found.name} can't be deleted`);
      if (typeof confirm !== "string" || confirm.trim() !== found.name) throw new BadRequestError("Type the league's name to confirm");
      await this.registry.remove(found.id);
      return found;
    });
    await withWriteLock(({ storage }) => storage.deleteGroupData(), groupRef(group.id));
    await new MemberService().removeAll(group.id);
  }

  /**
   * Makes the user a member of league `group`, or keeps the role they already
   * have there. A member without a player there gets one, named after them (#332).
   */
  async join(user: UserRecord, group: GroupRecord): Promise<MembershipView> {
    const { role } = await this.users.addMembership(user.id, group.id, "member");
    await new PlayerLinkService().provide(user.id, group.id);
    return view(group, role);
  }
}

/** A new invite code that no league (nor the shared code) uses. */
function unusedInviteCode(groups: GroupRecord[]): string {
  const codes = new Set(groups.map(inviteCodeOf));
  let code = newInviteCode();
  while (codes.has(code)) code = newInviteCode();
  return code;
}

function firstSeason(startDate: string): Season {
  return { id: 1, name: null, startDate, endDate: null, isActive: true, mmr: { ...DEFAULT_MMR_CONFIG } };
}
