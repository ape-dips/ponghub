import { beforeEach, describe, expect, it } from "vitest";
import { anonymous, login } from "./harness/api";
import { fakeRedisStore } from "./harness/fakeRedis";
import { addPlayers, ratings, recordWin, seasonStats } from "./harness/scenario";
import { seedSeasons } from "./harness/seed";
import type { Match } from "@/lib/types";

let api: Awaited<ReturnType<typeof login>>;
let Pam: number;
let Jim: number;

// K=32 and initial 1000 keep the hand-computed numbers below readable.
beforeEach(async () => {
  seedSeasons([{ id: 1, isActive: true, mmr: { initialRating: 1000, baseCoefficient: 32 } }]);
  api = await login();
  ({ Pam, Jim } = await addPlayers(api, "Pam", "Jim", "Dwight"));
});

const listMatches = async () => (await anonymous.get<Match[]>("/backend/matches")).body;

describe("recording a match", () => {
  it("stores the match and returns it", async () => {
    const res = await api.post<Match>("/backend/matches", {
      playerOneId: Pam,
      playerTwoId: Jim,
      winnerId: Jim,
      scores: [7, 11],
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: 1, playerIds: [Pam, Jim], winnerId: Jim, scores: [7, 11] });
    expect(Date.now() - new Date(res.body.recordedAt).getTime()).toBeLessThan(5_000);
    expect(await listMatches()).toEqual([res.body]);
  });

  it("lists matches newest first by recordedAt", async () => {
    const a = await recordWin(api, Pam, Jim, [11, 5], "2026-01-01T10:00:00.000Z");
    const b = await recordWin(api, Pam, Jim, [11, 5], "2026-01-03T10:00:00.000Z");
    const c = await recordWin(api, Pam, Jim, [11, 5], "2026-01-02T10:00:00.000Z");
    expect((await listMatches()).map((m) => m.id)).toEqual([b.id, c.id, a.id]);
  });

  it.each([
    ["same player twice", { playerTwoId: "PAM", winnerId: "PAM" }, 400],
    ["missing winner", { winnerId: undefined }, 400],
    ["winner not in the match", { winnerId: "DWIGHT" }, 400],
    ["unknown player", { playerTwoId: 999 }, 404],
    ["tie", { scores: [11, 11] }, 400],
    ["not won by two", { scores: [11, 10] }, 400],
    ["winner below 11", { scores: [10, 8] }, 400],
    ["winner has the lower score", { scores: [5, 11] }, 400],
    ["negative score", { scores: [11, -1] }, 400],
    ["fractional score", { scores: [11, 5.5] }, 400],
    ["three scores", { scores: [11, 5, 3] }, 400],
    ["missing scores", { scores: undefined }, 400],
    ["invalid recordedAt", { recordedAt: "yesterday" }, 400],
    ["non-string recordedAt", { recordedAt: 12345 }, 400],
  ])("rejects %s", async (_label, override, status) => {
    const ids: Record<string, unknown> = { PAM: Pam, DWIGHT: 3 };
    const body: Record<string, unknown> = { playerOneId: Pam, playerTwoId: Jim, winnerId: Pam, scores: [11, 5] };
    for (const [key, value] of Object.entries(override)) {
      body[key] = typeof value === "string" && value in ids ? ids[value] : value;
    }
    const res = await api.post("/backend/matches", body);
    expect(res.status).toBe(status);
    expect(await listMatches()).toEqual([]);
  });

  it.each([
    [[12, 10]],
    [[15, 13]],
    [[11, 0]],
  ] as [[number, number]][])("accepts %j", async (scores) => {
    expect((await recordWin(api, Pam, Jim, scores)).scores).toEqual(scores);
  });

  it("keeps every match when two are recorded at the same time", async () => {
    await Promise.all([recordWin(api, Pam, Jim), recordWin(api, Jim, Pam)]);
    expect(await listMatches()).toHaveLength(2);
  });

  it("accepts a backdated recordedAt", async () => {
    const match = await recordWin(api, Pam, Jim, [11, 5], "2025-12-24T18:00:00.000Z");
    expect(match.recordedAt).toBe("2025-12-24T18:00:00.000Z");
  });
});

describe("ratings", () => {
  // Equal ratings, K=32, margin 4 -> multiplier 1 + 0.5 * 2/9. Each side moves 17.78.
  // The API stores and serves ratings truncated to whole numbers.
  it("moves both players by the margin-scaled K-factor", async () => {
    await recordWin(api, Pam, Jim, [11, 7]);
    const r = await ratings();
    expect(r.get(Pam)).toBe(1017);
    expect(r.get(Jim)).toBe(982);
    expect(r.get(3)).toBe(1000);
  });

  it("does not depend on which side the winner was entered on", async () => {
    await api.post("/backend/matches", { playerOneId: Jim, playerTwoId: Pam, winnerId: Pam, scores: [7, 11] });
    const r = await ratings();
    expect(r.get(Pam)).toBe(1017);
    expect(r.get(Jim)).toBe(982);
  });

  it("updates win/loss records and head-to-head", async () => {
    await recordWin(api, Pam, Jim);
    await recordWin(api, Pam, Jim);
    await recordWin(api, Jim, Pam);
    const stats = await seasonStats();
    expect(stats.get(Pam)).toMatchObject({ matchesPlayed: 3, wins: 2, losses: 1 });
    expect(stats.get(Jim)).toMatchObject({ matchesPlayed: 3, wins: 1, losses: 2 });
    expect(stats.get(Pam)!.matchups).toEqual([
      expect.objectContaining({ opponentId: Jim, wins: 2, losses: 1, total: 3 }),
    ]);
  });

  it("replays backdated matches in time order, not entry order", async () => {
    await recordWin(api, Pam, Jim, [11, 2], "2026-01-02T10:00:00.000Z");
    await recordWin(api, Jim, Pam, [11, 9], "2026-01-01T10:00:00.000Z"); // entered later, played earlier
    const backdated = await ratings();

    fakeRedisStore.clear();
    seedSeasons([{ id: 1, isActive: true, mmr: { initialRating: 1000, baseCoefficient: 32 } }]);
    api = await login();
    await addPlayers(api, "Pam", "Jim", "Dwight");
    await recordWin(api, Jim, Pam, [11, 9], "2026-01-01T10:00:00.000Z");
    await recordWin(api, Pam, Jim, [11, 2], "2026-01-02T10:00:00.000Z");
    expect(backdated).toEqual(await ratings());
  });
});

describe("editing and deleting", () => {
  it("editing a match's result recalculates ratings", async () => {
    const match = await recordWin(api, Pam, Jim, [11, 7]);
    const res = await api.put<Match>(`/backend/matches/${match.id}`, {
      playerOneId: Pam,
      playerTwoId: Jim,
      winnerId: Jim,
      scores: [7, 11],
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: match.id, winnerId: Jim, recordedAt: match.recordedAt });
    const r = await ratings();
    expect(r.get(Jim)).toBe(1017);
    expect(r.get(Pam)).toBe(982);
  });

  it("validates edits like new matches and 404s unknown ids", async () => {
    const match = await recordWin(api, Pam, Jim);
    const bad = { playerOneId: Pam, playerTwoId: Jim, winnerId: Pam, scores: [11, 10] };
    expect((await api.put(`/backend/matches/${match.id}`, bad)).status).toBe(400);
    expect((await api.put(`/backend/matches/999`, { ...bad, scores: [11, 5] })).status).toBe(404);
    expect((await api.put(`/backend/matches/abc`, { ...bad, scores: [11, 5] })).status).toBe(404);
    expect(await listMatches()).toEqual([match]);
  });

  it("deleting a match restores ratings and records", async () => {
    const match = await recordWin(api, Pam, Jim);
    expect((await api.delete(`/backend/matches/${match.id}`)).status).toBe(204);
    expect(await listMatches()).toEqual([]);
    const stats = await seasonStats();
    expect(stats.get(Pam)).toMatchObject({ matchesPlayed: 0, wins: 0, losses: 0, finalElo: 1000 });
  });

  it("404s when deleting an unknown match", async () => {
    expect((await api.delete(`/backend/matches/999`)).status).toBe(404);
  });
});

// Known defects, kept executable. `it.fails` passes while the bug exists and
// turns red once it is fixed: then drop `.fails` so it guards the fix.
describe("known bugs", () => {
  it.fails("KNOWN BUG: match ids are reused after deleting the newest match", async () => {
    await recordWin(api, Pam, Jim);
    const second = await recordWin(api, Pam, Jim);
    await api.delete(`/backend/matches/${second.id}`);
    const third = await recordWin(api, Pam, Jim);
    expect(third.id).toBeGreaterThan(second.id);
  });

  it.fails("KNOWN BUG: an unreadable matches value is served as an empty list", async () => {
    fakeRedisStore.setRaw("matches", "{not json");
    expect((await anonymous.get("/backend/matches")).status).toBe(500);
  });

  it.fails("KNOWN BUG: recording over an unreadable matches value overwrites it", async () => {
    fakeRedisStore.setRaw("matches", "{not json");
    await api.post("/backend/matches", { playerOneId: Pam, playerTwoId: Jim, winnerId: Pam, scores: [11, 5] });
    expect(fakeRedisStore.getRaw("matches")).toBe("{not json");
  });
});
