import "server-only";

import { AccountStorage, type GroupRole, type UserRecord } from "@/lib/server/accounts/storage";
import { BadRequestError, ConflictError, NotFoundError } from "@/lib/server/errors";

// A group's members and their roles (#264). Every change holds the account
// lock, so the "at least one admin" check and the save after it can't
// interleave with another change to the same group.

/** A member as the group's admins see it, email included. */
/** `email` is null for accounts made with GitHub (#268). */
export type MemberView = { userId: string; name: string; email: string | null; role: GroupRole };

const USER_ID = /^[A-Za-z0-9-]{1,200}$/;
const LAST_ADMIN = "A league needs at least one admin. Make someone else an admin first.";

export function parseRole(body: unknown): GroupRole {
  const { role } = (body ?? {}) as Record<string, unknown>;
  if (role !== "admin" && role !== "member") throw new BadRequestError("The role is admin or member");
  return role;
}

const roleIn = (user: UserRecord, groupId: string) => user.memberships.find((m) => m.groupId === groupId)?.role ?? null;

export class MemberService {
  constructor(private readonly storage = new AccountStorage()) {}

  async list(groupId: string): Promise<MemberView[]> {
    const users = await Promise.all((await this.storage.groupMemberIds(groupId)).map((id) => this.storage.findUser(id)));
    return users.flatMap((user) => {
      const role = user && roleIn(user, groupId);
      return user && role ? [{ userId: user.id, name: user.name, email: user.email ?? null, role }] : [];
    });
  }

  async setRole(groupId: string, userId: string, role: GroupRole): Promise<MemberView> {
    return this.storage.withWriteLock(async () => {
      const user = await this.member(groupId, userId);
      if (roleIn(user, groupId) === "admin" && role !== "admin") await this.keepAnAdmin(groupId, userId);
      const memberships = user.memberships.map((m) => (m.groupId === groupId ? { groupId, role } : m));
      await this.storage.saveUser({ ...user, memberships });
      return { userId: user.id, name: user.name, email: user.email ?? null, role };
    });
  }

  async remove(groupId: string, userId: string): Promise<void> {
    await this.storage.withWriteLock(async () => {
      const user = await this.member(groupId, userId);
      if (roleIn(user, groupId) === "admin") await this.keepAnAdmin(groupId, userId);
      await this.storage.saveUser({ ...user, memberships: user.memberships.filter((m) => m.groupId !== groupId) });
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
