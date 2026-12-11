import { beforeEach, describe, expect, it } from "vitest";
import { anonymous, login } from "./harness/api";
import { addPlayers, recordWin, seasonStats } from "./harness/scenario";
import { seedSeasons, seedTournaments } from "./harness/seed";
import type { Match, Tournament, TournamentMatch } from "@/lib/types";

let api: Awaited<ReturnType<typeof login>>;
let ids: Record<string, number>;

beforeEach(async () => {
  seedSeasons([{ id: 1, isActive: true, mmr: { initialRating: 1000, baseCoefficient: 32 } }]);
  api = await login();
  ids = await addPlayers(api, "Marius", "Jørgen", "Aksel", "Ida", "Morten M");
});

async function create(participantIds: number[], name = "Office Cup") {
  const res = await api.post<Tournament>("/backend/tournaments", { name, participantIds });
  if (res.status !== 201) throw new Error(`create: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

/** One round of the bracket; the third-place match is `third(t)`. */
const round = (t: Tournament, r: number) =>
  t.matches.filter((m) => m.round === r && !m.thirdPlace).sort((a, b) => a.position - b.position);
const third = (t: Tournament) => t.matches.find((m) => m.thirdPlace)!;

async function play(t: Tournament, match: TournamentMatch, winnerId: number, format = "bo1") {
  const winnerIsOne = winnerId === match.playerOneId;
  const scores = format === "bo1" ? [winnerIsOne ? [11, 5] : [5, 11]] : [winnerIsOne ? [11, 5] : [5, 11], winnerIsOne ? [11, 7] : [7, 11]];
  return api.put<Tournament>(`/backend/tournaments/${t.id}/matches/${match.id}`, { winnerId, scores, format });
}

const listMatches = async () => (await anonymous.get<Match[]>("/backend/matches")).body;

describe("creating a tournament", () => {
  it("builds a seeded single-elimination bracket", async () => {
    const t = await create([ids.Marius, ids.Jørgen, ids.Aksel, ids.Ida]);
    expect(t).toMatchObject({ name: "Office Cup", status: "active" });
    expect(t.participantIds).toHaveLength(4);
    expect(round(t, 0)).toHaveLength(2);
    expect(round(t, 1)).toHaveLength(1);
    expect(round(t, 1)[0]).toMatchObject({ playerOneId: null, playerTwoId: null });
    const firstRoundPlayers = round(t, 0).flatMap((m) => [m.playerOneId, m.playerTwoId]);
    expect(firstRoundPlayers.sort()).toEqual([ids.Marius, ids.Jørgen, ids.Aksel, ids.Ida].sort());
  });

  it("seeds by current rating, highest first", async () => {
    await recordWin(api, ids.Ida, ids.Marius);
    await recordWin(api, ids.Ida, ids.Jørgen);
    await recordWin(api, ids.Aksel, ids.Marius);
    const t = await create([ids.Marius, ids.Jørgen, ids.Aksel, ids.Ida]);
    expect(t.participantIds[0]).toBe(ids.Ida);
    // Top two seeds can only meet in the final.
    const idaMatch = round(t, 0).find((m) => [m.playerOneId, m.playerTwoId].includes(ids.Ida))!;
    expect([idaMatch.playerOneId, idaMatch.playerTwoId]).not.toContain(ids.Aksel);
  });

  it("gives byes when the field isn't a power of two", async () => {
    const t = await create([ids.Marius, ids.Jørgen, ids.Aksel]);
    expect(round(t, 0).filter((m) => m.isBye)).toHaveLength(1);
  });

  it.each([
    ["no name", { name: "", participantIds: [1, 2] }],
    ["one participant", { name: "Cup", participantIds: [1] }],
    ["duplicate participants", { name: "Cup", participantIds: [1, 1] }],
    ["unknown participant", { name: "Cup", participantIds: [1, 999] }],
  ])("rejects %s", async (_label, body) => {
    expect((await api.post("/backend/tournaments", body)).status).toBe(400);
    expect((await anonymous.get<Tournament[]>("/backend/tournaments")).body).toEqual([]);
  });

  it("lists, fetches and deletes tournaments", async () => {
    const t = await create([ids.Marius, ids.Jørgen]);
    expect((await anonymous.get<Tournament[]>("/backend/tournaments")).body.map((x) => x.id)).toEqual([t.id]);
    expect((await anonymous.get<Tournament>(`/backend/tournaments/${t.id}`)).body.id).toBe(t.id);
    expect((await api.delete(`/backend/tournaments/${t.id}`)).status).toBe(200);
    expect((await anonymous.get(`/backend/tournaments/${t.id}`)).status).toBe(404);
    expect((await api.delete(`/backend/tournaments/${t.id}`)).status).toBe(404);
  });
});

describe("playing a tournament", () => {
  it("advances winners and completes with a champion once third place is played too", async () => {
    let t = await create([ids.Marius, ids.Jørgen, ids.Aksel, ids.Ida]);
    const [semiA, semiB] = round(t, 0);
    t = (await play(t, semiA, semiA.playerOneId!)).body;
    t = (await play(t, semiB, semiB.playerTwoId!)).body;
    const final = round(t, 1)[0];
    expect(final).toMatchObject({ playerOneId: semiA.playerOneId, playerTwoId: semiB.playerTwoId });
    expect(t.status).toBe("active");

    t = (await play(t, third(t), third(t).playerOneId!)).body;
    const res = await play(t, final, final.playerTwoId!);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "completed", winnerId: semiB.playerTwoId });
  });

  it("records every game played as a rated match", async () => {
    const t = await create([ids.Marius, ids.Jørgen]);
    const final = round(t, 0)[0];
    await play(t, final, final.playerOneId!, "bo3");
    expect(await listMatches()).toHaveLength(2);
    expect((await seasonStats()).get(final.playerOneId!)).toMatchObject({ wins: 2, losses: 0 });
  });

  it("stops recording games once a best-of series is decided", async () => {
    const t = await create([ids.Marius, ids.Jørgen]);
    const m = round(t, 0)[0];
    const res = await api.put(`/backend/tournaments/${t.id}/matches/${m.id}`, {
      winnerId: m.playerOneId,
      scores: [[11, 5], [11, 6], [11, 7]],
      format: "bo3",
    });
    expect(res.status).toBe(200);
    expect(await listMatches()).toHaveLength(2);
  });

  it("re-recording a result replaces its games and clears later rounds", async () => {
    let t = await create([ids.Marius, ids.Jørgen, ids.Aksel, ids.Ida]);
    const [semiA, semiB] = round(t, 0);
    t = (await play(t, semiA, semiA.playerOneId!)).body;
    t = (await play(t, semiB, semiB.playerOneId!)).body;
    t = (await play(t, third(t), third(t).playerOneId!)).body;
    t = (await play(t, round(t, 1)[0], semiA.playerOneId!)).body;
    expect(t.status).toBe("completed");
    expect(await listMatches()).toHaveLength(4);

    t = (await play(t, semiA, semiA.playerTwoId!)).body;
    expect(t.status).toBe("active");
    expect(t.winnerId).toBeUndefined();
    expect(round(t, 1)[0].playerOneId).toBe(semiA.playerTwoId);
    expect(round(t, 1)[0].winnerId).toBeUndefined();
    expect(third(t).winnerId).toBeUndefined();
    // The old semi game, the final's and third place's games are gone; the new semi game is in.
    expect(await listMatches()).toHaveLength(2);
  });

  it.each([
    ["winner not in the match", () => ({ winnerId: 999, scores: [[11, 5]], format: "bo1" }), 400],
    ["no scores", (m: TournamentMatch) => ({ winnerId: m.playerOneId, scores: [], format: "bo1" }), 400],
    ["malformed scores", (m: TournamentMatch) => ({ winnerId: m.playerOneId, scores: [[11]], format: "bo1" }), 400],
    ["missing winner", () => ({ scores: [[11, 5]], format: "bo1" }), 400],
  ])("rejects %s", async (_label, body, status) => {
    const t = await create([ids.Marius, ids.Jørgen]);
    const m = round(t, 0)[0];
    expect((await api.put(`/backend/tournaments/${t.id}/matches/${m.id}`, body(m))).status).toBe(status);
    expect(await listMatches()).toEqual([]);
  });

  it("rejects results for byes, undecided matches, and unknown ids", async () => {
    const t = await create([ids.Marius, ids.Jørgen, ids.Aksel]);
    const bye = round(t, 0).find((m) => m.isBye)!;
    const final = t.matches.find((m) => m.round === 1 && (m.playerOneId === null || m.playerTwoId === null));
    const body = { winnerId: ids.Marius, scores: [[11, 5]], format: "bo1" };
    expect((await api.put(`/backend/tournaments/${t.id}/matches/${bye.id}`, body)).status).toBe(400);
    if (final) expect((await api.put(`/backend/tournaments/${t.id}/matches/${final.id}`, body)).status).toBe(400);
    expect((await api.put(`/backend/tournaments/${t.id}/matches/nope`, body)).status).toBe(404);
    expect((await api.put(`/backend/tournaments/nope/matches/r0m0`, body)).status).toBe(404);
  });
});

describe("checking a series result", () => {
  // #137
  it("rejects a winner the game scores contradict", async () => {
    const t = await create([ids.Marius, ids.Jørgen]);
    const m = round(t, 0)[0];
    const res = await api.put(`/backend/tournaments/${t.id}/matches/${m.id}`, {
      winnerId: m.playerTwoId, // but player one won the only game
      scores: [[11, 5]],
      format: "bo1",
    });
    expect(res.status).toBe(400);
    expect(await listMatches()).toEqual([]);
  });

  // #138
  it("records nothing when a game mid-series is invalid", async () => {
    const t = await create([ids.Marius, ids.Jørgen]);
    const m = round(t, 0)[0];
    const res = await api.put(`/backend/tournaments/${t.id}/matches/${m.id}`, {
      winnerId: m.playerOneId,
      scores: [[11, 5], [11, 10]], // second game isn't won by two
      format: "bo3",
    });
    expect(res.status).toBe(400);
    expect(await listMatches()).toEqual([]);
  });

  it("rejects a series nobody has won yet", async () => {
    const t = await create([ids.Marius, ids.Jørgen]);
    const m = round(t, 0)[0];
    const res = await api.put(`/backend/tournaments/${t.id}/matches/${m.id}`, {
      winnerId: m.playerOneId,
      scores: [[11, 5], [5, 11]],
      format: "bo3",
    });
    expect(res.status).toBe(400);
    expect(await listMatches()).toEqual([]);
  });

  it("stores only the games that decided the series", async () => {
    const t = await create([ids.Marius, ids.Jørgen]);
    const m = round(t, 0)[0];
    const res = await api.put<Tournament>(`/backend/tournaments/${t.id}/matches/${m.id}`, {
      winnerId: m.playerOneId,
      scores: [[11, 5], [11, 6], [11, 7]],
      format: "bo3",
    });
    expect(res.body.matches[0].scores).toEqual([[11, 5], [11, 6]]);
  });
});

describe("correcting a knockout result", () => {
  it("keeps later rounds when only the score changes", async () => {
    let t = await create([ids.Marius, ids.Jørgen, ids.Aksel, ids.Ida]);
    const [semiA, semiB] = round(t, 0);
    t = (await play(t, semiA, semiA.playerOneId!)).body;
    t = (await play(t, semiB, semiB.playerOneId!)).body;
    t = (await play(t, third(t), third(t).playerOneId!)).body;
    t = (await play(t, round(t, 1)[0], semiA.playerOneId!)).body;

    const res = await api.put<Tournament>(`/backend/tournaments/${t.id}/matches/${semiA.id}`, {
      winnerId: semiA.playerOneId,
      scores: [[13, 11]],
      format: "bo1",
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "completed", winnerId: semiA.playerOneId });
    expect(round(res.body, 0)[0].scores).toEqual([[13, 11]]);
    expect(round(res.body, 1)[0]).toMatchObject({ winnerId: semiA.playerOneId, scores: [[11, 5]] });
    expect(third(res.body)).toMatchObject({ winnerId: semiA.playerTwoId, scores: [[11, 5]] });
    expect(await listMatches()).toHaveLength(4);
  });
});

describe("tournaments stored in the old bracket format (#208)", () => {
  const oldFormat = {
    id: "old-1",
    name: "March Cup",
    createdAt: "2026-03-01T10:00:00.000Z",
    status: "active",
    stageId: 0,
    bracket: { rounds: [] },
    seasonMatchLinks: {},
  };

  it("lists and fetches them without matches instead of failing", async () => {
    seedTournaments([oldFormat, "not a tournament", { name: "no id" }]);
    const list = await anonymous.get<Tournament[]>("/backend/tournaments");
    expect(list.status).toBe(200);
    expect(list.body).toEqual([expect.objectContaining({ id: "old-1", name: "March Cup", participantIds: [], matches: [] })]);
    const one = await anonymous.get<Tournament>("/backend/tournaments/old-1");
    expect(one.status).toBe(200);
    expect(one.body.matches).toEqual([]);
  });

  it("keeps them, and new tournaments, through the next write", async () => {
    seedTournaments([oldFormat]);
    await create([ids.Marius, ids.Jørgen], "New Cup");
    const names = (await anonymous.get<Tournament[]>("/backend/tournaments")).body.map((t) => t.name);
    expect(names.sort()).toEqual(["March Cup", "New Cup"]);
  });
});
