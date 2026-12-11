// Groups + knockout tournaments (#221), through the API only. With no matches
// recorded every player has the same rating, so the seeding is the order the
// participants are sent in: player n is seed n.
import { beforeEach, describe, expect, it } from "vitest";
import { anonymous, login } from "./harness/api";
import { addPlayers, recordWin } from "./harness/scenario";
import { seedSeasons, seedTournaments } from "./harness/seed";
import {
  createTournament,
  groupMatches,
  knockoutRound,
  pairings,
  playGroupStage,
  playMatch,
  thirdPlace,
} from "./harness/tournament";
import type { Match, Tournament } from "@/lib/types";

let api: Awaited<ReturnType<typeof login>>;

beforeEach(async () => {
  seedSeasons([{ id: 1, isActive: true, mmr: { initialRating: 1000, baseCoefficient: 32 } }]);
  api = await login();
});

/** Adds `n` players and returns their ids, seed order. */
async function league(n: number): Promise<number[]> {
  const ids = await addPlayers(api, ...Array.from({ length: n }, (_, i) => `Player ${i + 1}`));
  return Object.values(ids);
}

const groupsOf = (t: Tournament) => Object.fromEntries((t.groups ?? []).map((g) => [g.id, g.playerIds]));
const groupOf = (t: Tournament, id: number | null) => t.groups?.find((g) => g.playerIds.includes(id!))?.id;
/**
 * Who finishes `place` (1-based) in a group when the better seed wins every
 * match: the group's players are listed in seed order, so it's the nth of them.
 */
const at = (t: Tournament, group: string, place: number) => groupsOf(t)[group][place - 1];
/** The drawn groups keep the rules: top seeds one per group, everyone else placed once, seed order within a group. */
const expectDrawn = (t: Tournament, seeds: number[], sizes: number[]) => {
  const groups = t.groups!;
  expect(groups.map((g) => g.playerIds[0])).toEqual(seeds.slice(0, groups.length));
  expect(groups.map((g) => g.playerIds.length)).toEqual(sizes);
  expect(groups.flatMap((g) => g.playerIds).sort((a, b) => a - b)).toEqual([...seeds].sort((a, b) => a - b));
  for (const g of groups) expect(g.playerIds).toEqual([...g.playerIds].sort((a, b) => seeds.indexOf(a) - seeds.indexOf(b)));
};
const listMatches = async () => (await anonymous.get<Match[]>("/backend/matches")).body;

describe("creating a groups tournament", () => {
  it("draws the groups, schedules a round robin in each, and builds an empty knockout", async () => {
    const p = await league(12);
    const t = await createTournament(api, { participantIds: p, kind: "groups", groupCount: 3 });

    expect(t).toMatchObject({ kind: "groups", stage: "group", advancePerGroup: 2, status: "active" });
    expect(t.groups!.map((g) => g.name)).toEqual(["Group A", "Group B", "Group C"]);
    expectDrawn(t, p, [4, 4, 4]);
    for (const group of t.groups!) {
      const matches = groupMatches(t, group.id);
      expect(matches.map((m) => m.id)).toEqual([0, 1, 2, 3, 4, 5].map((n) => `g${group.id}m${n}`));
      const pairs = new Set(matches.map((m) => [m.playerOneId, m.playerTwoId].sort().join()));
      expect(pairs.size).toBe(6);
      expect(matches.every((m) => group.playerIds.includes(m.playerOneId!) && group.playerIds.includes(m.playerTwoId!))).toBe(true);
    }
    // 6 qualifiers: a bracket of 8 with byes for the top two seeds, nobody placed yet.
    const knockout = t.matches.filter((m) => m.stage === "knockout");
    expect(knockout).toHaveLength(8); // 4 + 2 + 1, and third place
    expect(knockout.every((m) => m.playerOneId === null && m.playerTwoId === null && m.winnerId === undefined)).toBe(true);
    expect(knockoutRound(t, 0).map((m) => m.isBye)).toEqual([true, false, true, false]);
  });

  it("defaults to groups of about four with two going through", async () => {
    const p = await league(8);
    const t = await createTournament(api, { participantIds: p, kind: "groups" });
    expect(t.advancePerGroup).toBe(2);
    expectDrawn(t, p, [4, 4]);
  });

  it("puts the extra players in the groups of the lower top seeds", async () => {
    const p = await league(14);
    const t = await createTournament(api, { participantIds: p, kind: "groups", groupCount: 4 });
    expectDrawn(t, p, [3, 3, 4, 4]);
  });

  it("draws the players below the top seeds at random", async () => {
    // Twenty draws of 9 players in 3 groups: by rating, seed 4 would always land in the same group.
    const p = await league(9);
    const groupsOfSeed4 = new Set<string | undefined>();
    for (let i = 0; i < 20; i++) {
      groupsOfSeed4.add(groupOf(await createTournament(api, { participantIds: p, kind: "groups", groupCount: 3 }), p[3]));
    }
    expect(groupsOfSeed4.size).toBeGreaterThan(1);
  });

  it("seeds the groups by current rating", async () => {
    const p = await league(6);
    await recordWin(api, p[5], p[0]);
    const t = await createTournament(api, { participantIds: p, kind: "groups", groupCount: 2 });
    expect(t.participantIds[0]).toBe(p[5]);
    expect(t.groups![0].playerIds[0]).toBe(p[5]);
  });

  it("keeps a knockout tournament a plain bracket", async () => {
    const p = await league(4);
    const t = await createTournament(api, { participantIds: p });
    expect(t.kind).toBe("knockout");
    expect(t.groups).toBeUndefined();
    expect(t.matches.every((m) => m.stage === "knockout")).toBe(true);
  });

  it.each([
    ["too few players per group", 5, { groupCount: 2 }],
    ["fewer than three players", 2, {}],
    ["no groups", 8, { groupCount: 0 }],
    ["a fractional group count", 8, { groupCount: 1.5 }],
    ["a group count that isn't a number", 8, { groupCount: "two" }],
    ["three going through", 8, { advancePerGroup: 3 }],
    ["a single qualifier", 4, { groupCount: 1, advancePerGroup: 1 }],
  ])("rejects %s", async (_label, n, options) => {
    const p = await league(n);
    const res = await api.post("/backend/tournaments", { name: "Cup", participantIds: p, kind: "groups", ...options });
    expect(res.status).toBe(400);
    expect((await anonymous.get<Tournament[]>("/backend/tournaments")).body).toEqual([]);
  });

  it("rejects an unknown kind", async () => {
    const p = await league(4);
    expect((await api.post("/backend/tournaments", { name: "Cup", participantIds: p, kind: "league" })).status).toBe(400);
  });
});

describe("group match order (#238)", () => {
  it("stores any order on a groups tournament, and plays the last round before the first", async () => {
    const p = await league(4);
    const t = await createTournament(api, { participantIds: p, kind: "groups", anyOrder: true });
    expect(t.anyOrder).toBe(true);
    expect((await anonymous.get<Tournament>(`/backend/tournaments/${t.id}`)).body.anyOrder).toBe(true);

    const last = groupMatches(t).at(-1)!;
    expect(last.round).toBe(2);
    const res = await playMatch(api, t, last, last.playerTwoId!);
    expect(res.status).toBe(200);
    expect(groupMatches(res.body).find((m) => m.id === last.id)?.winnerId).toBe(last.playerTwoId);
  });

  it("plays in rounds unless asked", async () => {
    const p = await league(4);
    expect((await createTournament(api, { participantIds: p, kind: "groups" })).anyOrder).toBeUndefined();
    expect((await createTournament(api, { participantIds: p, kind: "groups", anyOrder: false })).anyOrder).toBeUndefined();
  });

  it.each([
    ["on a knockout tournament", { anyOrder: true }],
    ["when it isn't true or false", { kind: "groups", anyOrder: "yes" }],
  ])("rejects any order %s", async (_label, options) => {
    const p = await league(4);
    const res = await api.post("/backend/tournaments", { name: "Cup", participantIds: p, ...options });
    expect(res.status).toBe(400);
    expect((await anonymous.get<Tournament[]>("/backend/tournaments")).body).toEqual([]);
  });
});

describe("the group stage", () => {
  it("records group matches as rated season matches", async () => {
    const p = await league(6);
    const t = await createTournament(api, { participantIds: p, kind: "groups", groupCount: 2 });
    const res = await playMatch(api, t, groupMatches(t)[0], groupMatches(t)[0].playerTwoId!, "bo3");
    expect(res.status).toBe(200);
    expect(res.body.matches.find((m) => m.id === groupMatches(t)[0].id)).toMatchObject({
      winnerId: groupMatches(t)[0].playerTwoId,
      scores: [[5, 11], [5, 11]],
      format: "bo3",
    });
    expect(await listMatches()).toHaveLength(2);
  });

  it("won't record a knockout match before the group stage ends", async () => {
    const p = await league(6);
    const t = await createTournament(api, { participantIds: p, kind: "groups", groupCount: 2 });
    const final = knockoutRound(t, 1)[0];
    const res = await api.put(`/backend/tournaments/${t.id}/matches/${final.id}`, { winnerId: p[0], scores: [[11, 5]], format: "bo1" });
    expect(res.status).toBe(400);
  });

  it("places a finished group's qualifiers in the knockout while other groups play on", async () => {
    const p = await league(12);
    let t = await createTournament(api, { participantIds: p, kind: "groups", groupCount: 3 });
    for (const m of groupMatches(t, "B")) t = (await playMatch(api, t, m, m.playerOneId!)).body;
    expect(t.stage).toBe("group");
    // Byes go to A1 and B1: B1 moves straight on, B2 waits for C2.
    expect(pairings(t)).toEqual([
      [null, null],
      [at(t, "B", 2), null],
      [at(t, "B", 1), null],
      [null, null],
    ]);
    expect(knockoutRound(t, 1).map((m) => [m.playerOneId, m.playerTwoId])).toEqual([[null, null], [at(t, "B", 1), null]]);
  });

  it("won't record a knockout match between placed players before every group is done", async () => {
    const p = await league(12);
    let t = await createTournament(api, { participantIds: p, kind: "groups", groupCount: 4, advancePerGroup: 1 });
    for (const m of [...groupMatches(t, "B"), ...groupMatches(t, "C")]) t = (await playMatch(api, t, m, m.playerOneId!)).body;
    const semi = knockoutRound(t, 0)[1];
    expect([semi.playerOneId, semi.playerTwoId]).toEqual([at(t, "B", 1), at(t, "C", 1)]);

    const res = await playMatch(api, t, semi, semi.playerOneId!);
    expect(res.status).toBe(400);
    expect(await listMatches()).toHaveLength(6);
  });

  it("fills the knockout when the last group match is decided, seeds 1 and 2 in opposite halves", async () => {
    const p = await league(8);
    let t = await createTournament(api, { participantIds: p, kind: "groups", groupCount: 2 });
    const [last, ...rest] = groupMatches(t).reverse();
    for (const m of rest) t = (await playMatch(api, t, m, m.playerOneId!)).body;
    // Group A is done, so its two are placed; group B's slots wait for its last match.
    expect(t.stage).toBe("group");
    expect(pairings(t)).toEqual([[at(t, "A", 1), null], [null, at(t, "A", 2)]]);

    t = (await playMatch(api, t, last, last.playerOneId!)).body;
    // The better seed won every match, so each group's top two are its first two players.
    expect(t.stage).toBe("knockout");
    expect(at(t, "A", 1)).toBe(p[0]);
    expect(at(t, "B", 1)).toBe(p[1]);
    expect(pairings(t)).toEqual([
      [at(t, "A", 1), at(t, "B", 2)],
      [at(t, "B", 1), at(t, "A", 2)],
    ]);
  });

  it("puts a group's winner and runner-up in opposite halves, so they can only meet in the final", async () => {
    const p = await league(16);
    const t = await playGroupStage(api, await createTournament(api, { participantIds: p, kind: "groups", groupCount: 4 }));
    // A1 and D1 start in the top half, B1 and C1 in the bottom; each runner-up goes to the other half.
    expect(pairings(t)).toEqual([
      [at(t, "A", 1), at(t, "C", 2)],
      [at(t, "D", 1), at(t, "B", 2)],
      [at(t, "B", 1), at(t, "D", 2)],
      [at(t, "C", 1), at(t, "A", 2)],
    ]);
    const half = (id: number | null) => (pairings(t).slice(0, 2).flat().includes(id) ? "top" : "bottom");
    for (const g of ["A", "B", "C", "D"]) expect(half(at(t, g, 1))).not.toBe(half(at(t, g, 2)));
  });

  it("splits the groups across the halves with byes in the bracket too", async () => {
    const p = await league(12);
    const t = await playGroupStage(api, await createTournament(api, { participantIds: p, kind: "groups", groupCount: 3 }));
    // A1 alone in the top half with a bye: B2 and C2 meet there for a semi-final against A1.
    expect(pairings(t)).toEqual([
      [at(t, "A", 1), null],
      [at(t, "B", 2), at(t, "C", 2)],
      [at(t, "B", 1), null],
      [at(t, "C", 1), at(t, "A", 2)],
    ]);
  });

  it("gives the byes to the best seeds and moves them on", async () => {
    const p = await league(12);
    const t = await playGroupStage(api, await createTournament(api, { participantIds: p, kind: "groups", groupCount: 3 }));
    const byes = knockoutRound(t, 0).filter((m) => m.isBye);
    expect(byes.map((m) => m.winnerId)).toEqual([p[0], p[1]]);
    expect(knockoutRound(t, 1).map((m) => m.playerOneId)).toEqual([p[0], p[1]]);
  });

  it("sends only group winners through when one advances per group", async () => {
    const p = await league(16);
    const t = await playGroupStage(
      api,
      await createTournament(api, { participantIds: p, kind: "groups", groupCount: 4, advancePerGroup: 1 }),
    );
    expect(pairings(t)).toEqual([
      [p[0], p[3]],
      [p[1], p[2]],
    ]);
  });

  it("plays a five-player tournament as one group and a final", async () => {
    const p = await league(5);
    let t = await createTournament(api, { participantIds: p, kind: "groups" });
    expect(t.groups).toHaveLength(1);
    expect(groupMatches(t)).toHaveLength(10);
    t = await playGroupStage(api, t);
    const final = knockoutRound(t, 0)[0];
    expect(knockoutRound(t, 1)).toEqual([]);
    expect([final.playerOneId, final.playerTwoId]).toEqual([p[0], p[1]]);
    t = (await playMatch(api, t, final, p[1])).body;
    expect(t).toMatchObject({ status: "completed", winnerId: p[1] });
  });

  it("plays through to a champion", async () => {
    const p = await league(8);
    let t = await playGroupStage(api, await createTournament(api, { participantIds: p, kind: "groups", groupCount: 2 }));
    for (const m of knockoutRound(t, 0)) t = (await playMatch(api, t, m, m.playerTwoId!)).body;
    const final = knockoutRound(t, 1)[0];
    // Both runners-up won their semi-finals.
    expect([final.playerOneId, final.playerTwoId]).toEqual([at(t, "B", 2), at(t, "A", 2)]);
    t = (await playMatch(api, t, final, at(t, "A", 2))).body;
    expect(t).toMatchObject({ status: "active", winnerId: at(t, "A", 2) });
    // The group winners lost their semi-finals, so they play for third.
    const third = thirdPlace(t)!;
    expect([third.playerOneId, third.playerTwoId]).toEqual([at(t, "A", 1), at(t, "B", 1)]);
    t = (await playMatch(api, t, third, at(t, "B", 1))).body;
    expect(t).toMatchObject({ status: "completed", winnerId: at(t, "A", 2) });
    expect(await listMatches()).toHaveLength(12 + 4);
  });
});

describe("a knockout filled under the old seeding", () => {
  /**
   * Stores `t` with round 1 paired the old way: A1 v D2, D1 v A2, B1 v C2,
   * C1 v B2. `firstPlayed`: A1 has already beaten D2.
   */
  function storeOldPairings(t: Tournament, firstPlayed = false) {
    const old = [["A", 1, "D", 2], ["D", 1, "A", 2], ["B", 1, "C", 2], ["C", 1, "B", 2]] as const;
    const matches = t.matches.map((m) => {
      if (m.stage !== "knockout" || m.round !== 0) return m;
      const [g1, p1, g2, p2] = old[m.position];
      const played = firstPlayed && m.position === 0 ? { winnerId: at(t, "A", 1), scores: [[11, 5]] } : {};
      return { ...m, playerOneId: at(t, g1, p1), playerTwoId: at(t, g2, p2), ...played };
    });
    seedTournaments([{ ...t, matches }]);
  }
  const fetchTournament = async (id: string) => (await anonymous.get<Tournament>(`/backend/tournaments/${id}`)).body;

  it("is re-seeded while no knockout match has a result", async () => {
    const p = await league(16);
    const t = await playGroupStage(api, await createTournament(api, { participantIds: p, kind: "groups", groupCount: 4 }));
    storeOldPairings(t);

    const reloaded = await fetchTournament(t.id);
    expect(pairings(reloaded)).toEqual([
      [at(t, "A", 1), at(t, "C", 2)],
      [at(t, "D", 1), at(t, "B", 2)],
      [at(t, "B", 1), at(t, "D", 2)],
      [at(t, "C", 1), at(t, "A", 2)],
    ]);
    // The first knockout result is recorded against the new pairings and keeps them.
    const first = knockoutRound(reloaded, 0)[0];
    const res = await playMatch(api, reloaded, first, first.playerOneId!);
    expect(res.status).toBe(200);
    expect(pairings(await fetchTournament(t.id))).toEqual(pairings(reloaded));
  });

  it("is left alone once a knockout result is in", async () => {
    const p = await league(16);
    const t = await playGroupStage(api, await createTournament(api, { participantIds: p, kind: "groups", groupCount: 4 }));
    storeOldPairings(t, true);

    expect(pairings(await fetchTournament(t.id))).toEqual([
      [at(t, "A", 1), at(t, "D", 2)],
      [at(t, "D", 1), at(t, "A", 2)],
      [at(t, "B", 1), at(t, "C", 2)],
      [at(t, "C", 1), at(t, "B", 2)],
    ]);
  });
});

describe("correcting a group result", () => {
  it("re-seeds the knockout while it hasn't started", async () => {
    const p = await league(6);
    let t = await playGroupStage(api, await createTournament(api, { participantIds: p, kind: "groups", groupCount: 2 }));
    const [a1, a2] = [at(t, "A", 1), at(t, "A", 2)];
    const [b1, b2] = [at(t, "B", 1), at(t, "B", 2)];
    expect(pairings(t)).toEqual([[a1, b2], [b1, a2]]);
    expect(await listMatches()).toHaveLength(6);

    // A's second seed actually beat its first, so A2 now tops group A with two wins.
    const wrong = groupMatches(t, "A").find((m) => m.playerOneId === a1 && m.playerTwoId === a2)!;
    const res = await playMatch(api, t, wrong, a2);
    expect(res.status).toBe(200);
    t = res.body;
    expect(t.stage).toBe("knockout");
    expect(pairings(t)).toEqual([[a2, b2], [b1, a1]]);
    // The old game was replaced, not added to.
    expect(await listMatches()).toHaveLength(6);
  });

  it("is refused once a knockout result is in", async () => {
    const p = await league(6);
    let t = await playGroupStage(api, await createTournament(api, { participantIds: p, kind: "groups", groupCount: 2 }));
    const semi = knockoutRound(t, 0)[0];
    t = (await playMatch(api, t, semi, semi.playerOneId!)).body;

    const groupMatch = groupMatches(t)[0];
    const res = await playMatch(api, t, groupMatch, groupMatch.playerTwoId!);
    expect(res.status).toBe(400);
    expect((await anonymous.get<Tournament>(`/backend/tournaments/${t.id}`)).body.matches.find((m) => m.id === groupMatch.id)?.winnerId).toBe(
      groupMatch.winnerId,
    );
  });
});
