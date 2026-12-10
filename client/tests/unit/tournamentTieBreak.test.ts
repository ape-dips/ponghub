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
 * results. Seeds in group order: Michael, Andy, Jim, Kevin.
 */
const MICHAEL = 1;
const ANDY = 14;
const JIM = 3;
const KEVIN = 7;

const groupC: Result[] = [
  [MICHAEL, KEVIN, 11, 5],
  [JIM, ANDY, 11, 9],
  [JIM, MICHAEL, 11, 5],
  [KEVIN, ANDY, 11, 6],
  [MICHAEL, ANDY, 11, 9],
  [KEVIN, JIM, 11, 8],
];
const seedsC = [MICHAEL, ANDY, JIM, KEVIN];

describe("a three-way tie on wins (Group C)", () => {
  const table = groupStandings(group(seedsC, groupC), "C");
  const row = (id: number) => table.find((r) => r.playerId === id)!;

  it("has Michael, Jim and Kevin level on two wins, in a head-to-head circle", () => {
    // Michael beat Kevin, Kevin beat Jim, Jim beat Michael: head-to-head can't pick anyone.
    expect([MICHAEL, JIM, KEVIN].map((id) => row(id).won)).toEqual([2, 2, 2]);
    expect(row(ANDY).won).toBe(0);
  });

  it("finds no difference in games, since every match was one game", () => {
    expect([MICHAEL, JIM, KEVIN].map((id) => row(id).gamesWon - row(id).gamesLost)).toEqual([1, 1, 1]);
  });

  it("puts Jim first on point difference", () => {
    // Points over all three matches, Andy included: Jim 30-25, Michael 27-25, Kevin 27-25.
    expect(row(JIM)).toMatchObject({ pointsWon: 30, pointsLost: 25 });
    expect(row(MICHAEL)).toMatchObject({ pointsWon: 27, pointsLost: 25 });
    expect(row(KEVIN)).toMatchObject({ pointsWon: 27, pointsLost: 25 });
    expect(row(ANDY)).toMatchObject({ gamesWon: 0, gamesLost: 3, pointsWon: 24, pointsLost: 33 });
  });

  it("puts Michael above Kevin on the match between them, the two left level", () => {
    expect(table.map((r) => [r.rank, r.playerId])).toEqual([
      [1, JIM],
      [2, MICHAEL],
      [3, KEVIN],
      [4, ANDY],
    ]);
  });

  it("sends Jim and Michael to the knockout", () => {
    expect(groupQualifiers(group(seedsC, groupC))).toEqual([JIM, MICHAEL]);
  });
});

describe("players still level after a tie-break start over from head-to-head", () => {
  it("splits the two left after first place by their match, even against the seeds", () => {
    // Group C again, but with Kevin seeded above Michael: Michael still beat Kevin.
    expect(order([KEVIN, ANDY, JIM, MICHAEL], groupC)).toEqual([JIM, MICHAEL, KEVIN, ANDY]);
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
