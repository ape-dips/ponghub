import type { Player } from "@/lib/types";
import type { LeagueMember } from "../settingsApi";

// Which members to link to which players in one go (#340), and the suggestion
// the link panel (#332) pre-picks for one member. Exact name, ignoring case; the
// admin still decides, so nothing here is fuzzy.

export type PlayerPair = { member: LeagueMember; player: Player; matches: number };

/** Matches the player has played, in every season. */
export const matchCount = (player: Player) => Object.values(player.seasons).reduce((sum, stats) => sum + stats.matchesPlayed, 0);

/**
 * The free player with the member's own name, if there is one: not the member's
 * current player, not linked to another member and not in `skip`. Players whose
 * account left count, since they're who a rejoining member was.
 */
export function suggestedPlayer(member: LeagueMember, members: LeagueMember[], players: Player[], skip?: ReadonlySet<number>): Player | undefined {
  const taken = new Set(members.flatMap((m) => (m.userId !== member.userId && m.player ? [m.player.id] : [])));
  const name = member.name.toLowerCase();
  return players.find((p) => p.id !== member.player?.id && p.name.toLowerCase() === name && !taken.has(p.id) && !skip?.has(p.id));
}

/**
 * A pair for every member who has no player, or only the empty one made at join,
 * and has a free player with their name. A player goes to one member only.
 */
export function sameNamePairs(members: LeagueMember[], players: Player[]): PlayerPair[] {
  const used = new Set<number>();
  const pairs: PlayerPair[] = [];
  for (const member of members) {
    const current = member.player && players.find((p) => p.id === member.player!.id);
    if (member.player && !(member.player.createdForAccount && (!current || matchCount(current) === 0))) continue;
    const player = suggestedPlayer(member, members, players, used);
    if (!player) continue;
    used.add(player.id);
    pairs.push({ member, player, matches: matchCount(player) });
  }
  return pairs;
}
