import { describe, expect, it } from "vitest";
import { groupQualifiers, groupStandings, roundRobinMatches } from "@/lib/tournamentGroups";
import { makeTournament } from "../fixtures/builders";

/** [winner, loser, winner's points, loser's points], one game each. */
type Result = [number, number, number, number];

/** A group "C" with players in seed order (best first) and the given results. */
function group(seeds: number[], results: Result[]) {
  const g = { id: "C", name: "Group C", playerIds: seeds };
  const matches = roundRobinMatches(g);
  for (const [winner, loser, w, l] of results) {
    const m = matches.find((x) => [x.playerOneId, x.playerTwoId].sort().join() === [winner, loser].sort().join())!;
    m.winnerId = winner;
    m.scores = [m.playerOneId === winner ? [w, l] : [l, w]];
  }
  return makeTournament({ kind: "groups", stage: "group", groups: [g], advancePerGroup: 2, participantIds: seeds, matches });
}

const order = (seeds: number[], results: Result[]) => groupStandings(group(seeds, results), "C").map((r) => r.playerId);

/**
 * A real three-way tie, the worked example in docs/how-it-works.md ("A three-way
 * tie, worked through"): Group C of a 16-player test tournament, with its stored
 * results. Seeds in group order: Marius, Morten M, Aksel, Kristoffer.
 */
const MARIUS = 1;
const MORTEN_M = 14;
const AKSEL = 3;
const KRISTOFFER = 7;

const groupC: Result[] = [
  [MARIUS, KRISTOFFER, 11, 5],
  [AKSEL, MORTEN_M, 11, 9],
  [AKSEL, MARIUS, 11, 5],
  [KRISTOFFER, MORTEN_M, 11, 6],
  [MARIUS, MORTEN_M, 11, 9],
  [KRISTOFFER, AKSEL, 11, 8],
];
const seedsC = [MARIUS, MORTEN_M, AKSEL, KRISTOFFER];

describe("a three-way tie on wins (Group C)", () => {
  const table = groupStandings(group(seedsC, groupC), "C");
  const row = (id: number) => table.find((r) => r.playerId === id)!;

  it("has Marius, Aksel and Kristoffer level on two wins, in a head-to-head circle", () => {
    // Marius beat Kristoffer, Kristoffer beat Aksel, Aksel beat Marius: head-to-head can't pick anyone.
    expect([MARIUS, AKSEL, KRISTOFFER].map((id) => row(id).won)).toEqual([2, 2, 2]);
    expect(row(MORTEN_M).won).toBe(0);
  });

  it("finds no difference in games, since every match was one game", () => {
    expect([MARIUS, AKSEL, KRISTOFFER].map((id) => row(id).gamesWon - row(id).gamesLost)).toEqual([1, 1, 1]);
  });

  it("puts Aksel first on point difference", () => {
    // Points over all three matches, Morten M included: Aksel 30-25, Marius 27-25, Kristoffer 27-25.
    expect(row(AKSEL)).toMatchObject({ pointsWon: 30, pointsLost: 25 });
    expect(row(MARIUS)).toMatchObject({ pointsWon: 27, pointsLost: 25 });
    expect(row(KRISTOFFER)).toMatchObject({ pointsWon: 27, pointsLost: 25 });
    expect(row(MORTEN_M)).toMatchObject({ gamesWon: 0, gamesLost: 3, pointsWon: 24, pointsLost: 33 });
  });

  it("puts Marius above Kristoffer on the match between them, the two left level", () => {
    expect(table.map((r) => [r.rank, r.playerId])).toEqual([
      [1, AKSEL],
      [2, MARIUS],
      [3, KRISTOFFER],
      [4, MORTEN_M],
    ]);
  });

  it("sends Aksel and Marius to the knockout", () => {
    expect(groupQualifiers(group(seedsC, groupC))).toEqual([AKSEL, MARIUS]);
  });
});

describe("players still level after a tie-break start over from head-to-head", () => {
  it("splits the two left after first place by their match, even against the seeds", () => {
    // Group C again, but with Kristoffer seeded above Marius: Marius still beat Kristoffer.
    expect(order([KRISTOFFER, MORTEN_M, AKSEL, MARIUS], groupC)).toEqual([AKSEL, MARIUS, KRISTOFFER, MORTEN_M]);
  });

  it("splits two players level at the top by their match, even against the seeds", () => {
    // A circle: 1 beats 2, 2 beats 3, 3 beats 1, all 11-9; everyone beats 4.
    // Points: 1 and 2 both +6, 3 only +4. 2 is the better seed, but 1 beat 2.
    const results: Result[] = [
      [1, 2, 11, 9],
      [2, 3, 11, 9],
      [3, 1, 11, 9],
      [1, 4, 11, 5],
      [2, 4, 11, 5],
      [3, 4, 11, 7],
    ];
    expect(order([2, 1, 3, 4], results)).toEqual([1, 2, 3, 4]);
  });

  it("still uses the seed when the two left never played", () => {
    // 1 and 2 are level with nothing between them, and their match is unplayed.
    const results: Result[] = [
      [1, 3, 11, 5],
      [2, 4, 11, 5],
    ];
    expect(order([1, 2, 3, 4], results)).toEqual([1, 2, 3, 4]);
    expect(order([2, 1, 3, 4], results)).toEqual([2, 1, 3, 4]);
  });
});
