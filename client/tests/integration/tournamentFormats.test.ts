// A tournament's series lengths: best of 3 in the groups, best of 5 in the
// knockout, best of 7 in the final, set at creation or on a running
// tournament. Without them, every match's length is picked when it's recorded.
import { beforeEach, describe, expect, it } from "vitest";
import { login } from "./harness/api";
import { addPlayers } from "./harness/scenario";
import { seedSeasons } from "./harness/seed";
import { createTournament, groupMatches, knockoutRound, playGroupStage, playMatch, thirdPlace } from "./harness/tournament";
import type { Tournament } from "@/lib/types";

let api: Awaited<ReturnType<typeof login>>;
let players: number[];

const FORMATS = { group: "bo3", knockout: "bo5", final: "bo7" } as const;

beforeEach(async () => {
  seedSeasons([{ id: 1, isActive: true, mmr: { initialRating: 1000, baseCoefficient: 32 } }]);
  api = await login();
  players = Object.values(await addPlayers(api, "Marius", "Jørgen", "Aksel", "Ida", "Morten M", "Kristoffer"));
});

/** Six players in two groups, two through: semifinals, then the final. */
const groups = (body: object = {}) =>
  createTournament(api, { participantIds: players, kind: "groups", groupCount: 2, advancePerGroup: 2, ...body });

const setFormats = (t: Tournament, formats: unknown) => api.patch<Tournament>(`/backend/tournaments/${t.id}`, { formats });

describe("series lengths set at creation", () => {
  it("stores them on the tournament", async () => {
    const t = await groups({ formats: FORMATS });
    expect(t.formats).toEqual(FORMATS);
  });

  it("leaves them out when none are given, so any length can be recorded", async () => {
    const t = await groups();
    expect(t.formats).toBeUndefined();
    const m = groupMatches(t)[0];
    expect((await playMatch(api, t, m, m.playerOneId!, "bo1")).status).toBe(200);
  });

  it("asks a knockout tournament for knockout and final only", async () => {
    const t = await createTournament(api, { participantIds: players.slice(0, 4), formats: { knockout: "bo3", final: "bo5" } });
    expect(t.formats).toEqual({ knockout: "bo3", final: "bo5" });
    const res = await api.post("/backend/tournaments", { name: "Cup", participantIds: players.slice(0, 4), formats: FORMATS });
    expect(res).toMatchObject({ status: 400, body: { error: "A knockout tournament has no group matches: leave out formats.group" } });
  });

  it.each([
    [{ group: "bo3", knockout: "bo5" }, "formats.final must be bo1, bo3, bo5 or bo7"],
    [{ group: "bo2", knockout: "bo5", final: "bo7" }, "formats.group must be bo1, bo3, bo5 or bo7"],
    ["bo3", "formats must be an object with group, knockout and final"],
  ])("rejects %j", async (formats, error) => {
    const res = await api.post("/backend/tournaments", { name: "Cup", participantIds: players, kind: "groups", formats });
    expect(res).toMatchObject({ status: 400, body: { error } });
  });
});

describe("recording with series lengths set", () => {
  it("takes a group match only as best of 3", async () => {
    const t = await groups({ formats: FORMATS });
    const m = groupMatches(t)[0];
    expect(await playMatch(api, t, m, m.playerOneId!, "bo1")).toMatchObject({
      status: 400,
      body: { error: "This tournament plays group matches as best of 3" },
    });
    const res = await playMatch(api, t, m, m.playerOneId!, "bo3");
    expect(res.status).toBe(200);
    expect(res.body.matches.find((x) => x.id === m.id)).toMatchObject({ format: "bo3", scores: [[11, 5], [11, 5]] });
  });

  it("takes knockout matches as best of 5 and the final as best of 7", async () => {
    let t = await groups({ formats: FORMATS });
    for (const m of groupMatches(t)) t = (await playMatch(api, t, m, m.playerOneId!, "bo3")).body;
    const [semi1, semi2] = knockoutRound(t, 0);
    expect(await playMatch(api, t, semi1, semi1.playerOneId!, "bo7")).toMatchObject({
      status: 400,
      body: { error: "This tournament plays knockout matches as best of 5" },
    });
    t = (await playMatch(api, t, semi1, semi1.playerOneId!, "bo5")).body;
    t = (await playMatch(api, t, semi2, semi2.playerOneId!, "bo5")).body;
    const [final] = knockoutRound(t, 1);
    expect(await playMatch(api, t, final, final.playerOneId!, "bo5")).toMatchObject({
      status: 400,
      body: { error: "This tournament plays the final as best of 7" },
    });
    t = (await playMatch(api, t, thirdPlace(t)!, thirdPlace(t)!.playerOneId!, "bo5")).body;
    const res = await playMatch(api, t, final, final.playerOneId!, "bo7");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "completed", winnerId: final.playerOneId });
    expect(res.body.matches.find((x) => x.id === final.id)!.scores).toHaveLength(4);
  });

  it("decides a best of 7 at four game wins", async () => {
    const t = await createTournament(api, { participantIds: players.slice(0, 2) });
    const [final] = knockoutRound(t, 0);
    const [one, two] = [final.playerOneId!, final.playerTwoId!];
    const url = `/backend/tournaments/${t.id}/matches/${final.id}`;
    const threeAll: [number, number][] = [[11, 5], [5, 11], [11, 5], [5, 11], [11, 5], [5, 11]];
    expect(await api.put(url, { winnerId: one, scores: threeAll, format: "bo7" })).toMatchObject({
      status: 400,
      body: { error: "The series isn't decided: a player needs 4 game wins." },
    });
    const res = await api.put<Tournament>(url, { winnerId: two, scores: [...threeAll, [5, 11]], format: "bo7" });
    expect(res.status).toBe(200);
    expect(res.body.winnerId).toBe(two);
  });
});

describe("setting series lengths on a running tournament", () => {
  it("applies them to the matches still to play, and keeps the results already in", async () => {
    let t = await groups();
    const [first, second] = groupMatches(t);
    t = (await playMatch(api, t, first, first.playerOneId!, "bo1")).body;

    const res = await setFormats(t, FORMATS);
    expect(res.status).toBe(200);
    expect(res.body.formats).toEqual(FORMATS);
    expect(res.body.matches.find((m) => m.id === first.id)).toMatchObject({ format: "bo1", scores: [[11, 5]] });

    expect((await playMatch(api, res.body, second, second.playerOneId!, "bo1")).status).toBe(400);
    expect((await playMatch(api, res.body, second, second.playerOneId!, "bo3")).status).toBe(200);
  });

  it("goes back to any length with null", async () => {
    const t = await groups({ formats: FORMATS });
    const res = await setFormats(t, null);
    expect(res.status).toBe(200);
    expect(res.body.formats).toBeUndefined();
    const m = groupMatches(res.body)[0];
    expect((await playMatch(api, res.body, m, m.playerOneId!, "bo1")).status).toBe(200);
  });

  it("refuses a finished tournament", async () => {
    let t = await createTournament(api, { participantIds: players.slice(0, 2) });
    t = (await playMatch(api, t, knockoutRound(t, 0)[0], players[0])).body;
    expect(await setFormats(t, { knockout: "bo3", final: "bo5" })).toMatchObject({
      status: 400,
      body: { error: "The tournament is finished, so its series lengths can't change" },
    });
  });

  it("checks the lengths like creation does", async () => {
    const t = await groups();
    expect(await setFormats(t, { group: "bo4", knockout: "bo5", final: "bo7" })).toMatchObject({
      status: 400,
      body: { error: "formats.group must be bo1, bo3, bo5 or bo7" },
    });
  });

  it("refuses a request without formats, so nothing is cleared by accident", async () => {
    const t = await groups({ formats: FORMATS });
    expect(await api.patch(`/backend/tournaments/${t.id}`, {})).toMatchObject({
      status: 400,
      body: { error: "formats is required: the series lengths, or null for any length" },
    });
    expect((await api.get<Tournament>(`/backend/tournaments/${t.id}`)).body.formats).toEqual(FORMATS);
  });

  it("answers 404 for an unknown tournament", async () => {
    expect((await api.patch("/backend/tournaments/nope", { formats: null })).status).toBe(404);
  });

  it("plays the whole group stage under the new lengths", async () => {
    let t = await groups();
    t = (await setFormats(t, FORMATS)).body;
    // playGroupStage records best of 1, which the tournament now refuses.
    await expect(playGroupStage(api, t)).rejects.toThrow(/400/);
  });
});
