import { describe, expect, it } from "vitest";
import { sameNamePairs } from "@/components/settings/league/sameNamePairs";
import type { LeagueMember } from "@/components/settings/settingsApi";
import type { Player } from "@/lib/types";
import { makePlayer } from "../fixtures/builders";

// Linking members to players with the same name in one go (#340): who gets a
// pair. The same suggestion the link panel pre-picks, for every member at once.

const member = (userId: string, name: string, player: LeagueMember["player"] = null): LeagueMember => ({
  userId,
  name,
  email: `${userId}@example.com`,
  role: "member",
  player,
});
const own = (id: number, name: string, createdForAccount = true): NonNullable<LeagueMember["player"]> => ({
  id,
  name,
  createdForAccount,
  nameBeforeLink: null,
});
const played = (id: number, name: string, matchesPlayed: number, extra: Partial<Player> = {}): Player =>
  makePlayer({ id, name, seasons: { "1": { matchesPlayed, wins: 0, losses: 0, winRate: 0 } }, ...extra });

describe("sameNamePairs", () => {
  it("pairs a member with no player with the free player of the same name, ignoring case", () => {
    const pairs = sameNamePairs([member("a", "Kari Nordmann")], [played(1, "kari NORDMANN", 12)]);
    expect(pairs.map((p) => [p.member.userId, p.player.id, p.matches])).toEqual([["a", 1, 12]]);
  });

  it("counts matches over every season", () => {
    const player = makePlayer({
      id: 1,
      name: "Ola",
      seasons: {
        "1": { matchesPlayed: 4, wins: 2, losses: 2, winRate: 0.5 },
        "2": { matchesPlayed: 3, wins: 1, losses: 2, winRate: 0.33 },
      },
    });
    expect(sameNamePairs([member("a", "Ola")], [player])[0].matches).toBe(7);
  });

  it("counts an empty player made at join as no player", () => {
    const members = [member("a", "Ola", own(2, "Ola 2"))];
    const players = [played(1, "Ola", 5), played(2, "Ola 2", 0)];
    expect(sameNamePairs(members, players).map((p) => [p.member.userId, p.player.id])).toEqual([["a", 1]]);
  });

  it("leaves out a member whose player has matches, or an older player linked before", () => {
    const members = [member("a", "Ola", own(2, "Ola 2")), member("b", "Kari", own(4, "Kari", false))];
    const players = [played(1, "Ola", 5), played(2, "Ola 2", 1), played(3, "Kari", 2), played(4, "Kari", 9)];
    expect(sameNamePairs(members, players)).toEqual([]);
  });

  it("doesn't offer a player linked to someone else, or a name that only differs in part", () => {
    const members = [member("a", "Ola"), member("b", "Ola B", own(1, "Ola", false)), member("c", "Kari")];
    const players = [played(1, "Ola", 3), played(2, "Karin", 3)];
    expect(sameNamePairs(members, players)).toEqual([]);
  });

  it("doesn't pair a member with their own player", () => {
    expect(sameNamePairs([member("a", "Ola", own(1, "Ola"))], [played(1, "Ola", 0)])).toEqual([]);
  });

  it("gives a player to one member only, the first in the list", () => {
    const members = [member("a", "Ola"), member("b", "ola")];
    const pairs = sameNamePairs(members, [played(1, "Ola", 3)]);
    expect(pairs.map((p) => [p.member.userId, p.player.id])).toEqual([["a", 1]]);
  });

  it("offers a player whose account left the league", () => {
    const pairs = sameNamePairs([member("a", "Ola")], [played(1, "Ola", 3, { hidden: true })]);
    expect(pairs.map((p) => p.player.id)).toEqual([1]);
  });
});
