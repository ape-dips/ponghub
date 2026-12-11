import { describe, expect, it } from "vitest";
import {
  addMissingThirdPlace,
  advanceWinner,
  buildKnockout,
  clearDownstream,
  groupKnockoutOrder,
  knockoutStarted,
  seedOrder,
  thirdPlaceMatch,
} from "@/lib/tournamentKnockout";
import { makeTournament } from "../fixtures/builders";
import type { TournamentMatch } from "@/lib/types";

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
/** One round of the bracket, without the third-place match. */
const round = (matches: TournamentMatch[], r: number) =>
  matches.filter((m) => m.round === r && !m.thirdPlace).sort((a, b) => a.position - b.position);

describe("seedOrder", () => {
  it("pairs the best with the worst and keeps 1 and 2 in opposite halves", () => {
    expect(seedOrder(2)).toEqual([1, 2]);
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });
});

describe("buildKnockout", () => {
  it("builds every round with known players and auto-advances byes", () => {
    const matches = buildKnockout([10, 20, 30, 40, 50, 60]);
    expect(round(matches, 0).map((m) => [m.playerOneId, m.playerTwoId, m.isBye])).toEqual([
      [10, null, true],
      [40, 50, false],
      [20, null, true],
      [30, 60, false],
    ]);
    expect(round(matches, 1).map((m) => [m.playerOneId, m.playerTwoId])).toEqual([
      [10, null],
      [20, null],
    ]);
    expect(round(matches, 2)).toHaveLength(1);
    expect(matches.find((m) => m.thirdPlace)).toMatchObject({ id: "third", round: 2, position: 1, playerOneId: null, playerTwoId: null });
    expect(matches.every((m) => m.stage === "knockout")).toBe(true);
    expect(round(matches, 0)[0]).toMatchObject({ id: "r0m0", winnerId: 10, scores: [[0, 0]] });
  });

  it("builds an empty bracket of the right shape when the players aren't known yet", () => {
    const matches = buildKnockout([null, null, null, null, null, null]);
    expect(matches).toHaveLength(8); // 4 + 2 + 1, and third place
    expect(round(matches, 0).map((m) => m.isBye)).toEqual([true, false, true, false]);
    expect(matches.every((m) => m.playerOneId === null && m.playerTwoId === null)).toBe(true);
    expect(matches.every((m) => m.winnerId === undefined)).toBe(true);
  });

  it("has a third-place match only when both semifinals are real matches", () => {
    expect(buildKnockout([1, 2]).some((m) => m.thirdPlace)).toBe(false);
    expect(buildKnockout([1, 2, 3]).some((m) => m.thirdPlace)).toBe(false); // seed 1 has a bye in the semifinals
    expect(buildKnockout([1, 2, 3, 4]).filter((m) => m.thirdPlace)).toHaveLength(1);
    expect(buildKnockout([1, 2, 3, 4, 5]).filter((m) => m.thirdPlace)).toHaveLength(1);
  });
});

describe("groupKnockoutOrder", () => {
  /** Which group each round-1 player comes from, per match, for winners-then-runners-up seeding. */
  function groupClashes(groupCount: number, advance: 1 | 2): number {
    const q = groupCount * advance;
    const order = groupKnockoutOrder(groupCount, advance);
    let clashes = 0;
    for (let i = 0; i < order.length; i += 2) {
      const [a, b] = [order[i], order[i + 1]];
      if (a <= q && b <= q && (a - 1) % groupCount === (b - 1) % groupCount) clashes++;
    }
    return clashes;
  }

  it("is the standard seed order when it already splits every group", () => {
    expect(groupKnockoutOrder(2, 2)).toEqual(seedOrder(4));
    expect(groupKnockoutOrder(3, 1)).toEqual(seedOrder(4));
    expect(groupKnockoutOrder(1, 2)).toEqual([1, 2]);
  });

  it.each(range(8).map((g) => g + 1))("keeps runners-up away from their own group winner with %i groups", (g) => {
    expect(groupClashes(g, 2)).toBe(0);
  });

  it.each(range(8))("puts a group's winner and runner-up in opposite halves with %i groups, like seeds 1 and 2", (g) => {
    const order = groupKnockoutOrder(g, 2);
    const half = order.length / 2;
    for (let group = 0; group < g; group++) {
      const [winner, runnerUp] = [order.indexOf(group + 1), order.indexOf(g + group + 1)];
      expect(winner < half).not.toBe(runnerUp < half);
    }
    expect([...order].sort((a, b) => a - b)).toEqual(range(order.length));
  });

  it("gives each half's runner-up places to the other half's runners-up, best seed first", () => {
    // Seeds 1-4 are A1 B1 C1 D1, 5-8 A2 B2 C2 D2. A1 and D1 start in the top half, so B2 and C2 do too.
    expect(groupKnockoutOrder(4, 2)).toEqual([1, 7, 4, 6, 2, 8, 3, 5]);
    // A1 alone in the top half: B2 and C2 meet there, A2 goes to the bottom against C1.
    expect(groupKnockoutOrder(3, 2)).toEqual([1, 8, 5, 6, 2, 7, 3, 4]);
  });

  it.each([
    [3, 2],
    [5, 2],
    [7, 2],
    [6, 1],
  ] as const)("gives the byes to the best seeds with %i groups advancing %i", (g, advance) => {
    const q = g * advance;
    const order = groupKnockoutOrder(g, advance);
    const byeSeeds = [];
    for (let i = 0; i < order.length; i += 2) if (order[i + 1] > q) byeSeeds.push(order[i]);
    expect(byeSeeds.sort((a, b) => a - b)).toEqual(range(order.length - q));
  });

  it("keeps seeds 1 and 2 in opposite halves", () => {
    for (const g of [2, 3, 4, 5, 6]) {
      const order = groupKnockoutOrder(g, 2);
      const half = order.length / 2;
      expect(order.slice(0, half)).toContain(1);
      expect(order.slice(half)).toContain(2);
    }
  });
});

describe("playing the knockout", () => {
  const bracket = () => makeTournament({ participantIds: [1, 2, 3, 4], matches: buildKnockout([1, 2, 3, 4]) });

  it("advances winners to the final and losers to third place, and completes once both are played", () => {
    const t = bracket();
    const [semiA, semiB] = round(t.matches, 0);
    semiA.winnerId = 4;
    advanceWinner(t, semiA);
    semiB.winnerId = 2;
    advanceWinner(t, semiB);
    const final = round(t.matches, 1)[0];
    const third = thirdPlaceMatch(t)!;
    expect(final).toMatchObject({ playerOneId: 4, playerTwoId: 2 });
    expect(third).toMatchObject({ playerOneId: 1, playerTwoId: 3 });
    expect(t.status).toBe("active");
    final.winnerId = 2;
    advanceWinner(t, final);
    expect(t).toMatchObject({ status: "active", winnerId: 2 });
    third.winnerId = 3;
    advanceWinner(t, third);
    expect(t).toMatchObject({ status: "completed", winnerId: 2 });
  });

  it("clears later results, third place included, and returns their match records", () => {
    const t = bracket();
    const [semiA, semiB] = round(t.matches, 0);
    const final = round(t.matches, 1)[0];
    const third = thirdPlaceMatch(t)!;
    Object.assign(semiA, { winnerId: 1, matchRecordIds: [1] });
    Object.assign(semiB, { winnerId: 2, matchRecordIds: [2] });
    Object.assign(final, { playerOneId: 1, playerTwoId: 2, winnerId: 1, scores: [[11, 3]], matchRecordIds: [3, 4] });
    Object.assign(third, { playerOneId: 4, playerTwoId: 3, winnerId: 3, scores: [[5, 11]], matchRecordIds: [5] });
    Object.assign(t, { status: "completed", winnerId: 1 });

    expect(clearDownstream(t, semiA).sort()).toEqual([3, 4, 5]);
    expect(final).toMatchObject({ playerOneId: null, playerTwoId: 2, winnerId: undefined, scores: undefined });
    expect(third).toMatchObject({ playerOneId: null, playerTwoId: 3, winnerId: undefined, scores: undefined, matchRecordIds: undefined });
    expect(t).toMatchObject({ status: "active", winnerId: undefined });
  });

  it("reopens the tournament, keeping the champion, when third place is corrected", () => {
    const t = bracket();
    const third = thirdPlaceMatch(t)!;
    Object.assign(t, { status: "completed", winnerId: 1 });
    expect(clearDownstream(t, third)).toEqual([]);
    expect(t).toMatchObject({ status: "active", winnerId: 1 });
  });

  it("adds third place to an active tournament stored without one, with the losers already known", () => {
    const matches = buildKnockout([1, 2, 3, 4]).filter((m) => !m.thirdPlace);
    const [semiA] = round(matches, 0);
    Object.assign(semiA, { winnerId: 4 });
    const active = makeTournament({ matches });
    addMissingThirdPlace(active);
    expect(thirdPlaceMatch(active)).toMatchObject({ playerOneId: 1, playerTwoId: null });
    addMissingThirdPlace(active);
    expect(active.matches.filter((m) => m.thirdPlace)).toHaveLength(1);

    const finished = makeTournament({ status: "completed", matches: buildKnockout([1, 2, 3, 4]).filter((m) => !m.thirdPlace) });
    addMissingThirdPlace(finished);
    expect(thirdPlaceMatch(finished)).toBeUndefined();
  });

  it("has started once a real knockout match has a result", () => {
    const t = makeTournament({ matches: buildKnockout([1, 2, 3]) });
    expect(knockoutStarted(t)).toBe(false); // a bye isn't a result
    const real = t.matches.find((m) => m.round === 0 && !m.isBye)!;
    real.winnerId = real.playerOneId!;
    expect(knockoutStarted(t)).toBe(true);
  });
});
