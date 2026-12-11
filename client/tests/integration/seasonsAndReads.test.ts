import { beforeEach, describe, expect, it } from "vitest";
import { anonymous, login } from "./harness/api";
import { addPlayers, ratings, recordWin, seasonStats } from "./harness/scenario";
import { seedSeasons } from "./harness/seed";
import type { Season } from "@/lib/types";

let api: Awaited<ReturnType<typeof login>>;

beforeEach(async () => {
  api = await login();
});

describe("seasons", () => {
  it("serves the active season as current", async () => {
    seedSeasons([
      { id: 1, isActive: false, name: "Spring" },
      { id: 2, isActive: true, name: "Summer" },
      { id: 3, isActive: false, name: "Autumn" },
    ]);
    expect((await anonymous.get<Season>("/backend/seasons/current")).body).toMatchObject({ id: 2, name: "Summer" });
    expect((await anonymous.get<Season[]>("/backend/seasons")).body.map((s) => s.id)).toEqual([1, 2, 3]);
  });

  it("falls back to the last season when none is active", async () => {
    seedSeasons([{ id: 1, isActive: false }, { id: 2, isActive: false }]);
    expect((await anonymous.get<Season>("/backend/seasons/current")).body.id).toBe(2);
  });

  it("rates with the active season's settings", async () => {
    seedSeasons([{ id: 7, isActive: true, mmr: { initialRating: 400, baseCoefficient: 64 } }]);
    const { Ida, Aksel } = await addPlayers(api, "Ida", "Aksel");
    await recordWin(api, Ida, Aksel, [11, 9]); // margin at minimum: multiplier 1, so +-32
    const r = await ratings(7);
    expect(r.get(Ida)).toBe(432);
    expect(r.get(Aksel)).toBe(368);
  });

  it("keeps stats under the active season's id", async () => {
    seedSeasons([{ id: 1, isActive: false }, { id: 2, isActive: true }]);
    const { Ida, Aksel } = await addPlayers(api, "Ida", "Aksel");
    await recordWin(api, Ida, Aksel);
    expect((await seasonStats(2)).get(Ida)).toMatchObject({ wins: 1 });
  });
});

describe("read models", () => {
  let Ida: number;
  let Aksel: number;

  beforeEach(async () => {
    seedSeasons([{ id: 1, isActive: true, mmr: { initialRating: 1000, baseCoefficient: 32 } }]);
    ({ Ida, Aksel } = await addPlayers(api, "Ida", "Aksel", "Jørgen"));
    await recordWin(api, Ida, Aksel, [11, 7], "2026-01-01T10:00:00.000Z");
    await recordWin(api, Ida, Aksel, [11, 3], "2026-01-02T10:00:00.000Z");
    await recordWin(api, Aksel, Ida, [11, 9], "2026-01-03T10:00:00.000Z");
  });

  it("previews a matchup with head-to-head win rates and the last game", async () => {
    const res = await anonymous.get<{
      headToHead: Record<string, unknown>;
      playerOne: { id: number };
      playerTwo: { id: number };
    }>(`/backend/matchup?player_one=${Ida}&player_two=${Aksel}`);
    expect(res.status).toBe(200);
    expect(res.body.playerOne.id).toBe(Ida);
    expect(res.body.playerTwo.id).toBe(Aksel);
    expect(res.body.headToHead.playerOneWinRate).toBeCloseTo(2 / 3, 5);
    expect(res.body.headToHead.playerTwoWinRate).toBeCloseTo(1 / 3, 5);
    expect(res.body.headToHead.lastGame).toMatchObject({ matchId: 3 });
  });

  it("hides head-to-head totals unless leaderboardMatchTotals is on", async () => {
    const res = await anonymous.get<{ headToHead: Record<string, unknown> }>(
      `/backend/matchup?player_one=${Ida}&player_two=${Aksel}`,
    );
    expect(Object.keys(res.body.headToHead).sort()).toEqual(["lastGame", "playerOneWinRate", "playerTwoWinRate"]);
  });

  it.each(["", "?player_one=1", "?player_one=1&player_two=x"])("400s on matchup query %j", async (query) => {
    expect((await anonymous.get(`/backend/matchup${query}`)).status).toBe(400);
  });

  it("lists a player's opponents with win rates", async () => {
    const res = await anonymous.get<Array<Record<string, unknown>>>(`/backend/players/${Ida}/matchups`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      expect.objectContaining({ opponentId: Aksel, opponentName: "Aksel", lastMatchId: 3 }),
    ]);
    expect(res.body[0].winRate).toBeCloseTo(2 / 3, 5);
    expect("wins" in res.body[0]).toBe(false); // totals toggle is off
  });

  it("computes global stats from match history", async () => {
    const res = await anonymous.get<Record<string, Record<string, unknown> | null>>("/backend/stats");
    expect(res.body.mostPlayedMatchup).toMatchObject({ count: 3 });
    expect(res.body.mostLopsidedWin).toMatchObject({ winnerName: "Ida", loserName: "Aksel", score: "11–3" });
    expect(res.body.longestWinStreak).toMatchObject({ playerName: "Ida", count: 2 });
    expect(res.body.mostActivePlayer).toMatchObject({ matchCount: 3 });
  });

  it("exports players, matches and seasons for backups", async () => {
    const res = await api.get<{ players: unknown[]; matches: unknown[]; seasons: unknown[]; exportedAt: string }>(
      "/backend/admin/export",
    );
    expect(res.status).toBe(200);
    expect(res.body.players).toHaveLength(3);
    expect(res.body.matches).toHaveLength(3);
    expect(res.body.seasons).toHaveLength(1);
    expect(Number.isNaN(Date.parse(res.body.exportedAt))).toBe(false);
  });
});
