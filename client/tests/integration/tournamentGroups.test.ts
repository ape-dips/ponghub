// Groups + knockout tournaments (#221), through the API only. With no matches
// recorded every player has the same rating, so the seeding is the order the
// participants are sent in: player n is seed n.
import { beforeEach, describe, expect, it } from "vitest";
import { anonymous, login } from "./harness/api";
import { addPlayers, recordWin } from "./harness/scenario";
import { seedSeasons } from "./harness/seed";
import {
  createTournament,
  groupMatches,
  knockoutRound,
  pairings,
  playGroupStage,
  playMatch,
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
const listMatches = async () => (await anonymous.get<Match[]>("/backend/matches")).body;

describe("creating a groups tournament", () => {
  it("snake-seeds the groups, schedules a round robin in each, and builds an empty knockout", async () => {
    const p = await league(12);
    const t = await createTournament(api, { participantIds: p, kind: "groups", groupCount: 3 });

    expect(t).toMatchObject({ kind: "groups", stage: "group", advancePerGroup: 2, status: "active" });
    expect(t.groups!.map((g) => g.name)).toEqual(["Group A", "Group B", "Group C"]);
    expect(groupsOf(t)).toEqual({
      A: [p[0], p[5], p[6], p[11]],
      B: [p[1], p[4], p[7], p[10]],
      C: [p[2], p[3], p[8], p[9]],
    });
    for (const group of t.groups!) {
      const matches = groupMatches(t, group.id);
      expect(matches.map((m) => m.id)).toEqual([0, 1, 2, 3, 4, 5].map((n) => `g${group.id}m${n}`));
      const pairs = new Set(matches.map((m) => [m.playerOneId, m.playerTwoId].sort().join()));
      expect(pairs.size).toBe(6);
      expect(matches.every((m) => group.playerIds.includes(m.playerOneId!) && group.playerIds.includes(m.playerTwoId!))).toBe(true);
    }
    // 6 qualifiers: a bracket of 8 with byes for the top two seeds, nobody placed yet.
    const knockout = t.matches.filter((m) => m.stage === "knockout");
    expect(knockout).toHaveLength(7);
    expect(knockout.every((m) => m.playerOneId === null && m.playerTwoId === null && m.winnerId === undefined)).toBe(true);
    expect(knockoutRound(t, 0).map((m) => m.isBye)).toEqual([true, false, true, false]);
  });

  it("defaults to groups of about four with two going through", async () => {
    const p = await league(8);
    const t = await createTournament(api, { participantIds: p, kind: "groups" });
    expect(t.advancePerGroup).toBe(2);
    expect(groupsOf(t)).toEqual({ A: [p[0], p[3], p[4], p[7]], B: [p[1], p[2], p[5], p[6]] });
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

  it("fills the knockout when the last group match is decided, seeds 1 and 2 in opposite halves", async () => {
    const p = await league(8);
    let t = await createTournament(api, { participantIds: p, kind: "groups", groupCount: 2 });
    const [last, ...rest] = groupMatches(t).reverse();
    for (const m of rest) t = (await playMatch(api, t, m, m.playerOneId!)).body;
    expect(t.stage).toBe("group");
    expect(pairings(t)).toEqual([[null, null], [null, null]]);

    t = (await playMatch(api, t, last, last.playerOneId!)).body;
    // A = 1 4 5 8 and B = 2 3 6 7; the better seed won every match.
    // Seeds: A1 = p1, B1 = p2, A2 = p4, B2 = p3.
    expect(t.stage).toBe("knockout");
    expect(pairings(t)).toEqual([
      [p[0], p[2]],
      [p[1], p[3]],
    ]);
  });

  it("never pairs a runner-up with their own group winner in round 1", async () => {
    const p = await league(16);
    const t = await playGroupStage(api, await createTournament(api, { participantIds: p, kind: "groups", groupCount: 4 }));
    // A1 B1 C1 D1 are seeds 1-4 (p1 p2 p3 p4), runners-up A2 B2 C2 D2 are p8 p7 p6 p5.
    expect(pairings(t)).toEqual([
      [p[0], p[4]],
      [p[3], p[7]],
      [p[1], p[5]],
      [p[2], p[6]],
    ]);
    for (const [one, two] of pairings(t)) expect(groupOf(t, one)).not.toBe(groupOf(t, two));
  });

  it("moves a runner-up when the standard seeding would pair them with their group winner", async () => {
    const p = await league(12);
    const t = await playGroupStage(api, await createTournament(api, { participantIds: p, kind: "groups", groupCount: 3 }));
    // Groups A = 1 6 7 12, B = 2 5 8 11, C = 3 4 9 10. Seeds: A1 B1 C1 = p1 p2 p3,
    // A2 B2 C2 = p6 p5 p4. Plain seeding pairs C1 with C2; B2 and C2 swap.
    expect(pairings(t)).toEqual([
      [p[0], null],
      [p[5], p[3]],
      [p[1], null],
      [p[2], p[4]],
    ]);
    for (const [one, two] of pairings(t)) if (two !== null) expect(groupOf(t, one)).not.toBe(groupOf(t, two));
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
    expect([final.playerOneId, final.playerTwoId]).toEqual([p[2], p[3]]);
    t = (await playMatch(api, t, final, p[3])).body;
    expect(t).toMatchObject({ status: "completed", winnerId: p[3] });
    expect(await listMatches()).toHaveLength(12 + 3);
  });
});

describe("correcting a group result", () => {
  it("re-seeds the knockout while it hasn't started", async () => {
    const p = await league(6);
    let t = await playGroupStage(api, await createTournament(api, { participantIds: p, kind: "groups", groupCount: 2 }));
    // A = 1 4 5, B = 2 3 6. A1 p1, B1 p2, A2 p4, B2 p3.
    expect(pairings(t)).toEqual([[p[0], p[2]], [p[1], p[3]]]);
    expect(await listMatches()).toHaveLength(6);

    // p4 actually beat p1, so group A is now p4 (two wins), p1, p5.
    const wrong = groupMatches(t, "A").find((m) => m.playerOneId === p[0] && m.playerTwoId === p[3])!;
    const res = await playMatch(api, t, wrong, p[3]);
    expect(res.status).toBe(200);
    t = res.body;
    expect(t.stage).toBe("knockout");
    expect(pairings(t)).toEqual([[p[3], p[2]], [p[1], p[0]]]);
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
