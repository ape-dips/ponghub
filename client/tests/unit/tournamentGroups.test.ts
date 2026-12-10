import { describe, expect, it } from "vitest";
import {
  defaultGroupCount,
  drawGroups,
  groupSizes,
  groupQualifiers,
  groupStandings,
  isGroupComplete,
  isGroupStageComplete,
  knockoutSlotLabels,
  maxGroupCount,
  roundRobinMatches,
} from "@/lib/tournamentGroups";
import { makeTournament } from "../fixtures/builders";
import type { Tournament, TournamentGroup, TournamentMatch } from "@/lib/types";

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("group count", () => {
  it.each([
    [3, 1],
    [5, 1],
    [6, 2],
    [8, 2],
    [9, 3],
    [12, 3],
    [13, 4],
    [16, 4],
    [24, 6],
  ])("defaults %i players to %i groups of at least three", (n, groups) => {
    expect(defaultGroupCount(n)).toBe(groups);
  });

  it("allows at most one group per three players", () => {
    expect(maxGroupCount(2)).toBe(0);
    expect(maxGroupCount(5)).toBe(1);
    expect(maxGroupCount(12)).toBe(4);
  });
});

describe("groupSizes", () => {
  it("splits players into sizes that differ by at most one, bigger groups last", () => {
    expect(groupSizes(10, 3)).toEqual([3, 3, 4]);
    expect(groupSizes(16, 4)).toEqual([4, 4, 4, 4]);
    expect(groupSizes(14, 4)).toEqual([3, 3, 4, 4]);
    expect(groupSizes(5, 0)).toEqual([]);
  });
});

describe("drawGroups", () => {
  /** A repeatable random source: a small LCG from a seed, values in [0, 1). */
  const seededRandom = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
  const draw = (n: number, groups: number, seed = 1) => drawGroups(range(n), groups, seededRandom(seed));

  it("puts the top seeds one per group, seed 1 heading A", () => {
    for (let seed = 1; seed <= 50; seed++) {
      expect(draw(16, 4, seed).map((g) => g.playerIds[0])).toEqual([1, 2, 3, 4]);
    }
  });

  it("places every player exactly once, in groups of the drawn sizes", () => {
    const groups = draw(14, 4);
    expect(groups.map((g) => g.id)).toEqual(["A", "B", "C", "D"]);
    expect(groups.map((g) => g.name)).toEqual(["Group A", "Group B", "Group C", "Group D"]);
    expect(groups.map((g) => g.playerIds.length)).toEqual([3, 3, 4, 4]);
    expect(groups.flatMap((g) => g.playerIds).sort((a, b) => a - b)).toEqual(range(14));
  });

  it("lists every group's players in seed order", () => {
    for (const g of draw(11, 3)) {
      expect(g.playerIds).toEqual([...g.playerIds].sort((a, b) => a - b));
    }
  });

  it("deals the rest at random, not by rating", () => {
    // With the rest dealt by rating, seed 5 would always land in the same group.
    const groupOfSeed5 = new Set(
      Array.from({ length: 40 }, (_, seed) => draw(16, 4, seed + 1).findIndex((g) => g.playerIds.includes(5))),
    );
    expect(groupOfSeed5).toEqual(new Set([0, 1, 2, 3]));
  });

  it("gives every non-top player an even chance of each group", () => {
    // 4000 draws of 8 players in 2 groups: seed 3 should join group A about half the time.
    let inA = 0;
    const random = seededRandom(7);
    for (let i = 0; i < 4000; i++) {
      if (drawGroups(range(8), 2, random)[0].playerIds.includes(3)) inA++;
    }
    expect(inA / 4000).toBeGreaterThan(0.45);
    expect(inA / 4000).toBeLessThan(0.55);
  });
});

describe("roundRobinMatches", () => {
  const pairKey = (m: TournamentMatch) => [m.playerOneId, m.playerTwoId].sort().join("-");

  it.each([3, 4, 5, 6])("pairs everyone in a group of %i exactly once", (size) => {
    const group: TournamentGroup = { id: "B", name: "Group B", playerIds: range(size).map((i) => i * 10) };
    const matches = roundRobinMatches(group);
    expect(matches).toHaveLength((size * (size - 1)) / 2);
    expect(new Set(matches.map(pairKey)).size).toBe(matches.length);
    expect(matches.map((m) => m.id)).toEqual(matches.map((_, i) => `gBm${i}`));
    for (const [i, m] of matches.entries()) {
      expect(m).toMatchObject({ stage: "group", groupId: "B", isBye: false, position: i });
      // The better seed is player one.
      expect(m.playerOneId!).toBeLessThan(m.playerTwoId!);
    }
  });

  it("schedules nobody twice in the same round", () => {
    const matches = roundRobinMatches({ id: "A", name: "Group A", playerIds: range(6) });
    const rounds = new Set(matches.map((m) => m.round));
    expect(rounds.size).toBe(5);
    for (const r of rounds) {
      const players = matches.filter((m) => m.round === r).flatMap((m) => [m.playerOneId, m.playerTwoId]);
      expect(new Set(players).size).toBe(players.length);
    }
  });
});

// ─── Standings ───────────────────────────────────────────────────────────────

/** A one-group tournament where `results` lists [winner, loser, scores] per match. */
function groupWith(playerIds: number[], results: [number, number, [number, number][]][]): Tournament {
  const group: TournamentGroup = { id: "A", name: "Group A", playerIds };
  const matches = roundRobinMatches(group);
  for (const [winner, loser, games] of results) {
    const m = matches.find((x) => [x.playerOneId, x.playerTwoId].sort().join() === [winner, loser].sort().join())!;
    m.winnerId = winner;
    // Scores are stored player one first; the test writes them winner first.
    m.scores = m.playerOneId === winner ? games : games.map(([a, b]) => [b, a]);
  }
  return makeTournament({ kind: "groups", stage: "group", groups: [group], advancePerGroup: 2, participantIds: playerIds, matches });
}

const order = (t: Tournament) => groupStandings(t, "A").map((s) => s.playerId);

describe("groupStandings", () => {
  it("counts played, won, lost, games and points", () => {
    const t = groupWith([1, 2, 3], [
      [1, 2, [[11, 5], [9, 11], [11, 7]]],
      [3, 1, [[11, 9]]],
    ]);
    expect(groupStandings(t, "A")).toEqual([
      { playerId: 3, rank: 1, played: 1, won: 1, lost: 0, gamesWon: 1, gamesLost: 0, pointsWon: 11, pointsLost: 9 },
      { playerId: 1, rank: 2, played: 2, won: 1, lost: 1, gamesWon: 2, gamesLost: 2, pointsWon: 40, pointsLost: 34 },
      { playerId: 2, rank: 3, played: 1, won: 0, lost: 1, gamesWon: 1, gamesLost: 2, pointsWon: 23, pointsLost: 31 },
    ]);
  });

  it("lists everyone by seed before a match is played", () => {
    const t = groupWith([4, 9, 2], []);
    expect(groupStandings(t, "A").map(({ playerId, rank, played }) => ({ playerId, rank, played }))).toEqual([
      { playerId: 4, rank: 1, played: 0 },
      { playerId: 9, rank: 2, played: 0 },
      { playerId: 2, rank: 3, played: 0 },
    ]);
  });

  it("returns nothing for an unknown group or a knockout tournament", () => {
    expect(groupStandings(groupWith([1, 2, 3], []), "Z")).toEqual([]);
    expect(groupStandings(makeTournament(), "A")).toEqual([]);
  });

  it("orders by wins first", () => {
    const t = groupWith([1, 2, 3], [
      [3, 1, [[11, 9]]],
      [3, 2, [[11, 9]]],
      [2, 1, [[11, 0]]],
    ]);
    expect(order(t)).toEqual([3, 2, 1]);
  });

  it("breaks a two-way tie on wins by head-to-head, even against a better game difference", () => {
    // 2 beat 1 narrowly; 1 crushed 4 and 2 lost to 3. 1 and 2 both have two wins.
    const t = groupWith([1, 2, 3, 4], [
      [2, 1, [[12, 10]]],
      [1, 3, [[11, 0]]],
      [1, 4, [[11, 0]]],
      [3, 2, [[11, 9]]],
      [2, 4, [[11, 9]]],
      [4, 3, [[11, 9]]],
    ]);
    const s = groupStandings(t, "A");
    expect(s.find((r) => r.playerId === 1)).toMatchObject({ won: 2, pointsWon: 32, pointsLost: 12 });
    expect(s.find((r) => r.playerId === 2)).toMatchObject({ won: 2 });
    expect(order(t).slice(0, 2)).toEqual([2, 1]);
  });

  it("skips head-to-head when three are tied, and uses game difference", () => {
    // A three-way circle: 1 beats 2, 2 beats 3, 3 beats 1, with different game counts.
    const t = groupWith([1, 2, 3], [
      [1, 2, [[11, 5], [11, 5]]],
      [2, 3, [[11, 5], [5, 11], [11, 5]]],
      [3, 1, [[11, 5], [5, 11], [11, 5]]],
    ]);
    // Games: 1 = 3-2 (+1), 3 = 3-3 (0), 2 = 2-3 (-1). Head-to-head would say nothing here.
    expect(order(t)).toEqual([1, 3, 2]);
  });

  it("uses point difference when wins and game difference are level", () => {
    const t = groupWith([1, 2, 3], [
      [1, 2, [[11, 9]]], // 1: +2 points
      [2, 3, [[11, 0]]], // 2: +11
      [3, 1, [[11, 5]]], // 3: +6, 1: -6
    ]);
    // Points: 1 = 16-20 (-4), 2 = 20-11 (+9), 3 = 11-16 (-5). All 1-1, games 1-1.
    expect(order(t)).toEqual([2, 1, 3]);
  });

  it("falls back to the original seed when everything else is level", () => {
    const t = groupWith([7, 3, 5], [
      [7, 3, [[11, 5]]],
      [3, 5, [[11, 5]]],
      [5, 7, [[11, 5]]],
    ]);
    expect(order(t)).toEqual([7, 3, 5]);
  });

  it("uses game and point difference for a two-way tie whose match is unplayed", () => {
    const t = groupWith([1, 2, 3], [
      [2, 3, [[11, 0]]],
      [1, 3, [[11, 5]]],
    ]);
    expect(order(t)).toEqual([2, 1, 3]);
  });

  it("gives the seed order for a two-way tie with nothing between them", () => {
    const t = groupWith([1, 2, 3, 4], [
      [1, 3, [[11, 5]]],
      [2, 4, [[11, 5]]],
    ]);
    expect(order(t).slice(0, 2)).toEqual([1, 2]);
  });
});

describe("group stage progress", () => {
  const full = () =>
    groupWith([1, 2, 3], [
      [1, 2, [[11, 5]]],
      [1, 3, [[11, 5]]],
      [2, 3, [[11, 5]]],
    ]);

  it("is complete once every group match is decided", () => {
    expect(isGroupStageComplete(full())).toBe(true);
    expect(isGroupStageComplete(groupWith([1, 2, 3], [[1, 2, [[11, 5]]]]))).toBe(false);
    expect(isGroupStageComplete(makeTournament())).toBe(false);
  });

  it("lists qualifiers as group winners in group order, then runners-up", () => {
    const groups: TournamentGroup[] = [
      { id: "A", name: "Group A", playerIds: [1, 4, 5] },
      { id: "B", name: "Group B", playerIds: [2, 3, 6] },
    ];
    const matches = groups.flatMap(roundRobinMatches);
    for (const m of matches) {
      // The worse seed wins every match, so standings reverse the seeding.
      m.winnerId = m.playerTwoId!;
      m.scores = [[5, 11]];
    }
    const t = makeTournament({ kind: "groups", groups, advancePerGroup: 2, matches, participantIds: range(6) });
    expect(groupQualifiers(t)).toEqual([5, 6, 4, 3]);
    expect(groupQualifiers({ ...t, advancePerGroup: 1 })).toEqual([5, 6]);
  });

  it("leaves the places of a group still playing empty", () => {
    const groups: TournamentGroup[] = [
      { id: "A", name: "Group A", playerIds: [1, 4, 5] },
      { id: "B", name: "Group B", playerIds: [2, 3, 6] },
    ];
    const matches = groups.flatMap(roundRobinMatches);
    for (const m of matches.filter((x) => x.groupId === "A")) {
      m.winnerId = m.playerOneId!;
      m.scores = [[11, 5]];
    }
    matches.find((x) => x.groupId === "B")!.winnerId = 2;
    const t = makeTournament({ kind: "groups", groups, advancePerGroup: 2, matches, participantIds: range(6) });
    expect(isGroupComplete(t, "A")).toBe(true);
    expect(isGroupComplete(t, "B")).toBe(false);
    expect(groupQualifiers(t)).toEqual([1, null, 4, null]);
  });
});

describe("knockoutSlotLabels", () => {
  const groups = (n: number) => drawGroups(range(n * 3), n, Math.random);

  it("names the group place in each round-1 slot, with byes empty", () => {
    const t = makeTournament({ kind: "groups", groups: groups(3), advancePerGroup: 2 });
    expect(knockoutSlotLabels(t)).toEqual({
      r0m0: ["A1", null],
      r0m1: ["B2", "C2"],
      r0m2: ["B1", null],
      r0m3: ["C1", "A2"],
    });
  });

  it("covers group winners only when one goes through", () => {
    const t = makeTournament({ kind: "groups", groups: groups(4), advancePerGroup: 1 });
    expect(knockoutSlotLabels(t)).toEqual({ r0m0: ["A1", "D1"], r0m1: ["B1", "C1"] });
  });

  it("is empty for a knockout tournament", () => {
    expect(knockoutSlotLabels(makeTournament())).toEqual({});
  });
});
