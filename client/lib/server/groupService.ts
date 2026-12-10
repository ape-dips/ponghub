import "server-only";

import { DEFAULT_MMR_CONFIG } from "@/lib/config";
import { GroupRegistry, inviteCodeOf, newGroupId, newInviteCode, type GroupRecord } from "@/lib/server/groupRegistry";
import { groupRef } from "@/lib/server/groups";
import { withWriteLock } from "@/lib/server/services/factory";
import { UserService } from "@/lib/server/accounts/users";
import { InviteAttempts } from "@/lib/server/accounts/limits";
import { isSiteAdmin } from "@/lib/server/accounts/siteAdmins";
import type { GroupRole, UserRecord } from "@/lib/server/accounts/storage";
import { BadRequestError, ConflictError, ForbiddenError, TooManyRequestsError } from "@/lib/server/errors";
import type { Season } from "@/lib/types";

// Creating and joining groups (#262), and what a session shows of them.

/** A group as its members see it: never its invite code or key prefix. */
export type MembershipView = { groupId: string; slug: string; name: string; role: GroupRole };
/** The signed-in user as the API shows them. Never a password hash, token version or invite code. */
/** What the API shows of a user. `email` is null for accounts made with GitHub (#268). */
export type SessionUser = { id: string; name: string; email: string | null; siteAdmin: boolean; memberships: MembershipView[] };
/** A new group as its creator sees it, invite code included: they're its admin, and share the code. */
export type CreatedGroup = Pick<GroupRecord, "id" | "slug" | "name" | "inviteCode" | "createdAt">;

const view = (group: GroupRecord, role: GroupRole): MembershipView => ({
  groupId: group.id,
  slug: group.slug,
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
    const memberships = user.memberships.flatMap(({ groupId, role }) => {
      const group = groups.get(groupId);
      return group ? [view(group, role)] : [];
    });
    return { id: user.id, name: user.name, email: user.email ?? null, siteAdmin: isSiteAdmin(user), memberships };
  }

  /**
   * Creates a group with its own season 1 and makes `creator` its admin. Holds
   * the registry's lock throughout, so two groups can't take the same slug,
   * and the new group's own lock while starting its season.
   */
  async create(creator: UserRecord, { name, slug }: { name: string; slug: string }): Promise<CreatedGroup> {
    if (!isSiteAdmin(creator)) throw new ForbiddenError("Only site admins can create groups");
    const group = await this.registry.withWriteLock(async () => {
      const groups = await this.registry.list();
      if (groups.some((g) => g.slug === slug)) throw new ConflictError("Another group has that slug");
      const ids = new Set(groups.map((g) => g.id));
      const codes = new Set(groups.map(inviteCodeOf));
      let id = newGroupId();
      while (ids.has(id)) id = newGroupId();
      let inviteCode = newInviteCode();
      while (codes.has(inviteCode)) inviteCode = newInviteCode();

      const ref = groupRef(id);
      const createdAt = new Date().toISOString();
      const record: GroupRecord = { ...ref, slug, name, inviteCode, createdAt };
      await withWriteLock(async ({ storage }) => storage.saveSeasons([firstSeason(createdAt)]), ref);
      await this.registry.add(record);
      return record;
    });
    await this.users.addMembership(creator.id, group.id, "admin");
    return { id: group.id, slug: group.slug, name: group.name, inviteCode: group.inviteCode, createdAt: group.createdAt };
  }

  /**
   * The group an invite code joins. Wrong codes count against the IP and the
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

  /** Makes the user a member of `group`, or keeps the role they already have there. */
  async join(user: UserRecord, group: GroupRecord): Promise<MembershipView> {
    const { role } = await this.users.addMembership(user.id, group.id, "member");
    return view(group, role);
  }
}

function firstSeason(startDate: string): Season {
  return { id: 1, name: null, startDate, endDate: null, isActive: true, mmr: { ...DEFAULT_MMR_CONFIG } };
}
