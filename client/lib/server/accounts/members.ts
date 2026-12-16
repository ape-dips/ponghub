import "server-only";

import { AccountStorage, type GroupRole, type UserRecord } from "@/lib/server/accounts/storage";
import { BadRequestError, ConflictError, NotFoundError } from "@/lib/server/errors";
import { LAST_ADMIN_MESSAGE as LAST_ADMIN } from "@/lib/permissions";
import { PlayerLinkService, membershipIn, playersById, type LinkedPlayer } from "@/lib/server/accounts/playerLinks";
import type { PlayerIdentity } from "@/lib/types";

// A group's members and their roles (#264). Every change holds the account
// lock, so the "at least one admin" check and the save after it can't
// interleave with another change to the same group.

/**
 * A member as the group's admins see it, email included. `email` is null for
 * accounts made with GitHub (#268); `player` is the league's player linked to
 * the account (#332), or null: whether it was made for the account (changing
 * player deletes it) and the name it had before the link (unlinking gives it
 * back, #343).
 */
export type MemberView = { userId: string; name: string; email: string | null; role: GroupRole; player: MemberPlayer | null };
export type MemberPlayer = PlayerIdentity & { createdForAccount: boolean; nameBeforeLink: string | null };

const USER_ID = /^[A-Za-z0-9-]{1,200}$/;

export function parseRole(body: unknown): GroupRole {
  const { role } = (body ?? {}) as Record<string, unknown>;
  if (role !== "admin" && role !== "member") throw new BadRequestError("The role is admin or member");
  return role;
}

const roleIn = (user: UserRecord, groupId: string) => membershipIn(user, groupId)?.role ?? null;

function viewOf(user: UserRecord, groupId: string, players: Map<number, LinkedPlayer>): MemberView | null {
  const membership = membershipIn(user, groupId);
  if (!membership) return null;
  const linked = membership.playerId === undefined ? undefined : players.get(membership.playerId);
  const player = linked ? { ...linked, createdForAccount: !!membership.createdForAccount } : null;
  return { userId: user.id, name: user.name, email: user.email ?? null, role: membership.role, player };
}

export class MemberService {
  constructor(private readonly storage = new AccountStorage()) {}

  async list(groupId: string): Promise<MemberView[]> {
    const [users, players] = await Promise.all([
      Promise.all((await this.storage.groupMemberIds(groupId)).map((id) => this.storage.findUser(id))),
      playersById(groupId),
    ]);
    return users.flatMap((user) => {
      const view = user && viewOf(user, groupId, players);
      return view ? [view] : [];
    });
  }

  async setRole(groupId: string, userId: string, role: GroupRole): Promise<MemberView> {
    return this.storage.withWriteLock(async () => {
      const user = await this.member(groupId, userId);
      if (roleIn(user, groupId) === "admin" && role !== "admin") await this.keepAnAdmin(groupId, userId);
      const changed = { ...user, memberships: user.memberships.map((m) => (m.groupId === groupId ? { ...m, role } : m)) };
      await this.storage.saveUser(changed);
      return viewOf(changed, groupId, await playersById(groupId))!;
    });
  }

  /**
   * Gives a member with no player a new one, named after the account (#332):
   * how a league's creator, who gets none, can play there. Already has one: 409.
   */
  async createPlayer(groupId: string, userId: string): Promise<MemberView> {
    return this.storage.withWriteLock(async () => {
      const user = await this.member(groupId, userId);
      const current = membershipIn(user, groupId)?.playerId;
      const players = await playersById(groupId);
      const existing = current === undefined ? undefined : players.get(current);
      if (existing) throw new ConflictError(`${user.name} already plays as ${existing.name}`);
      const { user: linked } = await new PlayerLinkService(this.storage).create(user, groupId);
      return viewOf(linked, groupId, await playersById(groupId))!;
    });
  }

  /** Links a member to one of the league's players (#332); see PlayerLinkService.link() for the rules. */
  async linkPlayer(groupId: string, userId: string, playerId: number): Promise<MemberView> {
    return this.storage.withWriteLock(async () => {
      const { user } = await new PlayerLinkService(this.storage).link(await this.member(groupId, userId), groupId, playerId);
      return viewOf(user, groupId, await playersById(groupId))!;
    });
  }

  /** Unlinks a member's player (#343); see PlayerLinkService.unlink() for the rules. */
  async unlinkPlayer(groupId: string, userId: string): Promise<MemberView> {
    return this.storage.withWriteLock(async () => {
      const user = await new PlayerLinkService(this.storage).unlink(await this.member(groupId, userId), groupId);
      return viewOf(user, groupId, new Map())!;
    });
  }

  async remove(groupId: string, userId: string): Promise<void> {
    await this.storage.withWriteLock(async () => {
      const user = await this.member(groupId, userId);
      if (roleIn(user, groupId) === "admin") await this.keepAnAdmin(groupId, userId);
      await this.storage.saveUser({ ...user, memberships: user.memberships.filter((m) => m.groupId !== groupId) });
      // Their player stays in history but leaves the Leaderboard (#332).
      await new PlayerLinkService(this.storage).hide(user, [groupId]);
    });
  }

  /** Takes every member out of the group and deletes its member index (#326), when the league is deleted. */
  async removeAll(groupId: string): Promise<void> {
    await this.storage.withWriteLock(async () => {
      for (const id of await this.storage.groupMemberIds(groupId)) {
        const user = await this.storage.findUser(id);
        if (user) await this.storage.saveUser({ ...user, memberships: user.memberships.filter((m) => m.groupId !== groupId) });
      }
      await this.storage.deleteGroupMemberIndex(groupId);
    });
  }

  private async member(groupId: string, userId: string): Promise<UserRecord> {
    // Account ids are UUIDs; anything else in the URL never reaches a key.
    const user = USER_ID.test(userId) ? await this.storage.findUser(userId) : null;
    if (!user || !roleIn(user, groupId)) throw new NotFoundError("Member not found");
    return user;
  }

  /** Throws 409 unless the group has an admin other than `userId`. */
  private async keepAnAdmin(groupId: string, userId: string): Promise<void> {
    for (const member of await this.list(groupId)) {
      if (member.userId !== userId && member.role === "admin") return;
    }
    throw new ConflictError(LAST_ADMIN);
  }
}
