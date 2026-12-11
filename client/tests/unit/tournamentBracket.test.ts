import { describe, expect, it } from "vitest";
import {
  championPath,
  currentRound,
  groupProblem,
  groupListOrder,
  knockoutRounds,
  latestResults,
  roundName,
  roundShortName,
  upNext,
} from "@/components/tournament/bracket";
import type { TournamentMatch } from "@/lib/types";
import { makeTournament } from "../fixtures/builders";
import { EN, NB } from "@/components/tournament/copy";

const ko = (id: string, round: number, position: number, p1: number | null, p2: number | null, extra: Partial<TournamentMatch> = {}): TournamentMatch => ({
  id,
  round,
  position,
  playerOneId: p1,
  playerTwoId: p2,
  isBye: false,
  stage: "knockout",
  ...extra,
});
const group = (id: string, groupId: string, p1: number, p2: number, extra: Partial<TournamentMatch> = {}): TournamentMatch =>
  ko(id, 0, 0, p1, p2, { stage: "group", groupId, ...extra });

describe("knockoutRounds", () => {
  it("groups knockout matches by round in bracket order and leaves group matches out", () => {
    const t = makeTournament({
      matches: [ko("r1m0", 1, 0, null, null), ko("r0m1", 0, 1, 3, 4), group("gAm0", "A", 1, 2), ko("r0m0", 0, 0, 1, 2)],
    });
    expect(knockoutRounds(t).map((r) => r.map((m) => m.id))).toEqual([["r0m0", "r0m1"], ["r1m0"]]);
  });

  it("treats matches without a stage as knockout (old tournaments)", () => {
    const t = makeTournament({ matches: [ko("r0m0", 0, 0, 1, 2, { stage: undefined })] });
    expect(knockoutRounds(t)).toHaveLength(1);
  });

  it("is empty with no knockout matches", () => {
    expect(knockoutRounds(makeTournament())).toEqual([]);
  });
});

describe("round names", () => {
  it("names the last three rounds and numbers the rest", () => {
    expect([0, 1, 2, 3].map((i) => roundName(i, 4))).toEqual(["Round 1", "Quarterfinal", "Semifinal", "Final"]);
    expect([0, 1, 2, 3].map((i) => roundShortName(i, 4))).toEqual(["R1", "QF", "SF", "Final"]);
  });
});

describe("currentRound", () => {
  it("is the earliest round with a playable, undecided match", () => {
    const rounds = [[ko("a", 0, 0, 1, 2, { winnerId: 1 }), ko("b", 0, 1, 3, 4)], [ko("c", 1, 0, 1, null)]];
    expect(currentRound(rounds)).toBe(0);
  });

  it("is round one while the groups are still filling it", () => {
    const rounds = [[ko("r0m0", 0, 0, null, null), ko("r0m1", 0, 1, null, null)], [ko("r1m0", 1, 0, null, null)]];
    expect(currentRound(rounds)).toBe(0);
  });

  it("is the final once everything is decided", () => {
    const rounds = [[ko("a", 0, 0, 1, 2, { winnerId: 1 })], [ko("c", 1, 0, 1, 3, { winnerId: 1 })]];
    expect(currentRound(rounds)).toBe(1);
  });
});

describe("upNext", () => {
  it("lists playable matches with nobody twice, taking turns between groups", () => {
    const t = makeTournament({
      matches: [
        group("gAm0", "A", 1, 4),
        group("gAm1", "A", 1, 5),
        group("gAm2", "A", 4, 5),
        group("gBm0", "B", 2, 3),
        group("gBm1", "B", 2, 6),
        ko("r0m0", 0, 0, null, null),
      ],
    });
    expect(upNext(t).map((m) => m.id)).toEqual(["gAm0", "gBm0"]);
  });

  it("skips decided matches, byes and matches still waiting for a player", () => {
    const t = makeTournament({
      matches: [
        ko("r0m0", 0, 0, 1, 2, { winnerId: 1 }),
        ko("r0m1", 0, 1, 3, null, { isBye: true }),
        ko("r1m0", 1, 0, 1, 3),
        ko("r1m1", 1, 1, 5, null),
      ],
    });
    expect(upNext(t).map((m) => m.id)).toEqual(["r1m0"]);
  });

  it("leaves out a knockout match with both players placed until the group stage is over", () => {
    const matches = [group("gAm0", "A", 1, 4), ko("r0m1", 0, 1, 2, 3)];
    expect(upNext(makeTournament({ kind: "groups", stage: "group", matches })).map((m) => m.id)).toEqual(["gAm0"]);
    expect(upNext(makeTournament({ kind: "groups", stage: "knockout", matches })).map((m) => m.id)).toEqual(["gAm0", "r0m1"]);
  });

  it("stops at the limit", () => {
    const t = makeTournament({ matches: [1, 2, 3].map((i) => ko(`r0m${i}`, 0, i, i * 10, i * 10 + 1)) });
    expect(upNext(t, 2)).toHaveLength(2);
  });

  it("queues no group match when they're played in any order, only the knockout", () => {
    const matches = [group("gAm0", "A", 1, 4), group("gAm1", "A", 1, 5, { winnerId: 1 }), ko("r0m0", 0, 0, 1, 2)];
    expect(upNext(makeTournament({ anyOrder: true, matches })).map((m) => m.id)).toEqual(["r0m0"]);
    expect(upNext(makeTournament({ anyOrder: true, matches: matches.slice(0, 2) }))).toEqual([]);
  });
});

describe("groupListOrder", () => {
  const matches = [group("m0", "A", 1, 2, { winnerId: 1 }), group("m1", "A", 3, 4), group("m2", "A", 1, 3, { winnerId: 3 }), group("m3", "A", 2, 4)];

  it("keeps the round order when the group plays in rounds", () => {
    expect(groupListOrder(matches, false).map((m) => m.id)).toEqual(["m0", "m1", "m2", "m3"]);
  });

  it("lists the matches still to play first when the order is free", () => {
    expect(groupListOrder(matches, true).map((m) => m.id)).toEqual(["m1", "m3", "m0", "m2"]);
  });
});

describe("championPath", () => {
  it("holds the knockout matches the champion won, not byes or group matches", () => {
    const t = makeTournament({
      winnerId: 1,
      matches: [
        group("gAm0", "A", 1, 2, { winnerId: 1 }),
        ko("r0m0", 0, 0, 1, null, { isBye: true, winnerId: 1 }),
        ko("r0m1", 0, 1, 3, 4, { winnerId: 3 }),
        ko("r1m0", 1, 0, 1, 3, { winnerId: 1 }),
      ],
    });
    expect([...championPath(t)]).toEqual(["r1m0"]);
  });

  it("is empty while there's no champion", () => {
    expect(championPath(makeTournament({ matches: [ko("r0m0", 0, 0, 1, 2, { winnerId: 1 })] })).size).toBe(0);
  });
});

describe("tournament copy", () => {
  it("names the rounds in Norwegian for the TV display, counted from the final", () => {
    expect([0, 1, 2, 3, 4].map((r) => NB.roundName(r, 5))).toEqual(["Runde 1", "Runde 2", "Kvartfinale", "Semifinale", "Finale"]);
    expect([0, 1, 2, 3].map((r) => NB.roundShortName(r, 4))).toEqual(["R1", "KF", "SF", "Finale"]);
    expect(NB.groupName({ id: "B", name: "Group B", playerIds: [] })).toBe("Gruppe B");
  });

  it("keeps the site's English names", () => {
    expect([0, 1, 2, 3].map((r) => EN.roundName(r, 4))).toEqual(["Round 1", "Quarterfinal", "Semifinal", "Final"]);
  });
});

describe("latestResults", () => {
  it("lists decided matches newest record first, leaving out byes and open matches", () => {
    const t = makeTournament({
      matches: [
        group("gAm0", "A", 1, 2, { winnerId: 1, matchRecordIds: [10] }),
        ko("r0m0", 0, 0, 1, null, { isBye: true, winnerId: 1 }),
        ko("r0m1", 0, 1, 3, 4, { winnerId: 3, matchRecordIds: [12, 14, 13] }),
        ko("r0m2", 0, 2, 5, 6, { winnerId: 6, matchRecordIds: [11] }),
        ko("r1m0", 1, 0, 1, 3),
      ],
    });
    expect(latestResults(t).map((m) => m.id)).toEqual(["r0m1", "r0m2", "gAm0"]);
    expect(latestResults(t, 1).map((m) => m.id)).toEqual(["r0m1"]);
  });
});

describe("group options", () => {
  it("explains options that can't make a tournament", () => {
    expect(groupProblem(2, 1, 2)).toBe("Groups need at least 3 players.");
    expect(groupProblem(8, 3, 2)).toBe("8 players make at most 2 groups of 3.");
    expect(groupProblem(4, 1, 1)).toBe("At least two players must advance.");
    expect(groupProblem(6, 2, 1)).toBeNull();
    expect(groupProblem(3, 1, 2)).toBeNull();
  });
});
