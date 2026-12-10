import { describe, expect, it } from "vitest";
import { groupQualifiers, groupStandings, roundRobinMatches } from "@/lib/tournamentGroups";
import { makeTournament } from "../fixtures/builders";
import type { TournamentGroup } from "@/lib/types";

/**
 * A real three-way tie, the worked example in docs/how-it-works.md ("A three-way
 * tie, worked through"): Group C of a 16-player test tournament, with its stored
 * results. Seeds in group order: Michael (1), Andy (14), Jim (3), Kevin (7).
 */
const MICHAEL = 1;
const ANDY = 14;
const JIM = 3;
const KEVIN = 7;

const group: TournamentGroup = { id: "C", name: "Group C", playerIds: [MICHAEL, ANDY, JIM, KEVIN] };

// [winner, loser, winner's points, loser's points], one game each.
const results: [number, number, number, number][] = [
  [MICHAEL, KEVIN, 11, 5],
  [JIM, ANDY, 11, 9],
  [JIM, MICHAEL, 11, 5],
  [KEVIN, ANDY, 11, 6],
  [MICHAEL, ANDY, 11, 9],
  [KEVIN, JIM, 11, 8],
];

function groupC() {
  const matches = roundRobinMatches(group);
  for (const [winner, loser, w, l] of results) {
    const m = matches.find((x) => [x.playerOneId, x.playerTwoId].sort().join() === [winner, loser].sort().join())!;
    m.winnerId = winner;
    m.scores = [m.playerOneId === winner ? [w, l] : [l, w]];
  }
  return makeTournament({ kind: "groups", stage: "group", groups: [group], advancePerGroup: 2, participantIds: group.playerIds, matches });
}

describe("a three-way tie on wins (Group C)", () => {
  const table = groupStandings(groupC(), "C");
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

  it("puts Michael above Kevin on seed, with wins, games and points all level", () => {
    expect(table.map((r) => [r.rank, r.playerId])).toEqual([
      [1, JIM],
      [2, MICHAEL],
      [3, KEVIN],
      [4, ANDY],
    ]);
  });

  it("sends Jim and Michael to the knockout", () => {
    expect(groupQualifiers(groupC())).toEqual([JIM, MICHAEL]);
  });
});
