import "server-only";

import { AccountStorage, type Membership, type UserRecord } from "@/lib/server/accounts/storage";
import { groupRef } from "@/lib/server/groups";
import { getServices, withWriteLock } from "@/lib/server/services/factory";
import { BadRequestError, ConflictError, NotFoundError } from "@/lib/server/errors";
import type { PlayerIdentity } from "@/lib/types";

// Accounts linked to players (#332). A membership can point at one of its
// league's players (`playerId`): one player per account per league, one account
// per player. While linked, the player has the account's name. The owner's rules:
// joining gives the member a new player; a league admin can link them to an
// older player instead; leaving hides the player, keeping its history.
//
// Account changes hold the account lock and, inside it, the league's own write
// lock for the players, always in that order.

export const membershipIn = (user: UserRecord, groupId: string): Membership | undefined =>
  user.memberships.find((m) => m.groupId === groupId);

const withPlayer = (user: UserRecord, groupId: string, playerId: number): UserRecord => ({
  ...user,
  memberships: user.memberships.map((m) => (m.groupId === groupId ? { ...m, playerId } : m)),
});

export function parsePlayerId(body: unknown): number {
  const { playerId } = (body ?? {}) as Record<string, unknown>;
  if (typeof playerId !== "number" || !Number.isInteger(playerId) || playerId < 1) throw new BadRequestError("Pick a player");
  return playerId;
}

/** A league's players by id, for showing who its members are linked to. */
export async function playersById(groupId: string): Promise<Map<number, PlayerIdentity>> {
  const { playerService } = await getServices(groupRef(groupId));
  return new Map(playerService.players.map((p) => [p.id, { id: p.id, name: p.name }]));
}

export class PlayerLinkService {
  constructor(private readonly storage = new AccountStorage()) {}

  /**
   * Gives a member with no player in the league a new one, named after the
   * account and linked to it. Already linked, or not a member: nothing changes.
   */
  provide(userId: string, groupId: string): Promise<UserRecord | null> {
    return this.storage.withWriteLock(async () => {
      const user = await this.storage.findUser(userId);
      const membership = user && membershipIn(user, groupId);
      if (!user || !membership || membership.playerId !== undefined) return user;
      return (await this.create(user, groupId)).user;
    });
  }

  /** Creates a player named after the account and links it. The caller holds the account lock and has checked `user` is a member. */
  async create(user: UserRecord, groupId: string): Promise<{ user: UserRecord; player: PlayerIdentity }> {
    const player = await withWriteLock(({ playerService }) => playerService.createLinkedPlayer(user.name), groupRef(groupId));
    const linked = withPlayer(user, groupId, player.id);
    await this.storage.saveUser(linked);
    return { user: linked, player: { id: player.id, name: player.name } };
  }

  /**
   * Links a member to one of the league's players. The player they had (the one
   * made when they joined) is removed if it has no matches; with matches the
   * link is refused (409), never merged. A player linked to someone else: 409.
   * The caller holds the account lock and has checked `user` is a member.
   */
  async link(user: UserRecord, groupId: string, playerId: number): Promise<{ user: UserRecord; player: PlayerIdentity }> {
    const current = membershipIn(user, groupId)?.playerId;
    const holder = await this.holderOf(groupId, playerId, user.id);
    const player = await withWriteLock(async ({ playerService, matchService }) => {
      const target = playerService.getPlayer(playerId);
      if (!target) throw new NotFoundError("Player not found");
      if (holder) throw new ConflictError(`${target.name} is already linked to ${holder.name}`);
      const old = current !== undefined && current !== playerId ? playerService.getPlayer(current) : undefined;
      if (old) {
        if (matchService.getMatches().some((m) => m.playerIds.includes(old.id))) {
          throw new ConflictError(`${old.name} already has matches, so ${user.name} can't be linked to ${target.name}`);
        }
        await playerService.deletePlayer(old.id);
      }
      return playerService.linkTo(playerId, user.name);
    }, groupRef(groupId));
    const linked = withPlayer(user, groupId, player.id);
    await this.storage.saveUser(linked);
    return { user: linked, player };
  }

  /** Hides the user's player in each of these leagues, once they've left it. The caller holds the account lock. */
  async hide(user: UserRecord, groupIds: string[]): Promise<void> {
    for (const groupId of groupIds) {
      const playerId = membershipIn(user, groupId)?.playerId;
      if (playerId !== undefined) await withWriteLock(({ playerService }) => playerService.hide(playerId), groupRef(groupId));
    }
  }

  /** Gives the user's linked players their (new) name, in every league. The caller holds the account lock. */
  async rename(user: UserRecord): Promise<void> {
    for (const { groupId, playerId } of user.memberships) {
      if (playerId === undefined) continue;
      await withWriteLock(async ({ playerService }) => {
        if (playerService.getPlayer(playerId)) await playerService.linkTo(playerId, user.name);
      }, groupRef(groupId));
    }
  }

  /** The other member of the league linked to this player, if any. */
  private async holderOf(groupId: string, playerId: number, exceptUserId: string): Promise<UserRecord | null> {
    for (const id of await this.storage.groupMemberIds(groupId)) {
      if (id === exceptUserId) continue;
      const other = await this.storage.findUser(id);
      if (other && membershipIn(other, groupId)?.playerId === playerId) return other;
    }
    return null;
  }
}
