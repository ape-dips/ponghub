// Every write is a load-modify-save of a whole list, so two writes that
// overlap must not lose each other's change (#140). These fire requests at
// the same time and check that every change survives.
import { beforeEach, describe, expect, it } from "vitest";
import { anonymous, login } from "./harness/api";
import { addPlayers, recordWin, seasonStats } from "./harness/scenario";
import { seedSeasons } from "./harness/seed";
import { createTournament, groupMatches, knockoutRound, playMatch } from "./harness/tournament";
import type { Match, Player, Tournament } from "@/lib/types";

let api: Awaited<ReturnType<typeof login>>;

beforeEach(async () => {
  seedSeasons([{ id: 1, isActive: true }]);
  api = await login();
});

const players = async () => (await anonymous.get<Player[]>("/backend/players")).body;
const matches = async () => (await anonymous.get<Match[]>("/backend/matches")).body;

describe("concurrent writes", () => {
  it("keeps every player created at the same time, each with its own id", async () => {
    const names = ["Kristoffer", "Øystein", "Åse", "Tobias"];
    const results = await Promise.all(names.map((name) => api.post<Player>("/backend/players", { name })));

    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(results.map((r) => r.body.id).sort()).toEqual([1, 2, 3, 4]);
    expect((await players()).map((p) => p.name).sort()).toEqual([...names].sort());
  });

  it("creates a name only once when it is submitted twice at the same time", async () => {
    const results = await Promise.all([
      api.post("/backend/players", { name: "Kristoffer" }),
      api.post("/backend/players", { name: "kristoffer" }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await players()).toHaveLength(1);
  });

  it("keeps a rename and a match recorded at the same time", async () => {
    const { Ida, Aksel } = await addPlayers(api, "Ida", "Aksel");
    const [rename] = await Promise.all([
      api.put(`/backend/players/${Ida}`, { name: "Ida Johansen" }),
      recordWin(api, Ida, Aksel),
    ]);

    expect(rename.status).toBe(200);
    expect((await players()).map((p) => p.name)).toEqual(["Ida Johansen", "Aksel"]);
    expect(await matches()).toHaveLength(1);
    expect((await seasonStats()).get(Ida)).toMatchObject({ wins: 1, losses: 0 });
  });

  it("keeps a new player and a match recorded at the same time", async () => {
    const { Ida, Aksel } = await addPlayers(api, "Ida", "Aksel");
    const [created] = await Promise.all([
      api.post<Player>("/backend/players", { name: "Jørgen" }),
      recordWin(api, Ida, Aksel),
    ]);

    expect(created.body).toMatchObject({ id: 3, name: "Jørgen" });
    expect((await players()).map((p) => p.name)).toEqual(["Ida", "Aksel", "Jørgen"]);
    expect(await matches()).toHaveLength(1);
  });

  it("keeps every tournament created at the same time, each with its own id", async () => {
    const { Ida, Aksel, Jørgen, Åse } = await addPlayers(api, "Ida", "Aksel", "Jørgen", "Åse");
    const results = await Promise.all([
      api.post<Tournament>("/backend/tournaments", { name: "Spring Cup", participantIds: [Ida, Aksel] }),
      api.post<Tournament>("/backend/tournaments", { name: "Autumn Cup", participantIds: [Jørgen, Åse] }),
    ]);

    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(2);
    const stored = (await anonymous.get<Tournament[]>("/backend/tournaments")).body;
    expect(stored.map((t) => t.name).sort()).toEqual(["Autumn Cup", "Spring Cup"]);
  });

  // #193: tournament writes load, change and save the whole list.
  it("keeps tournaments created while another is deleted", async () => {
    const { Ida, Aksel, Jørgen, Åse } = await addPlayers(api, "Ida", "Aksel", "Jørgen", "Åse");
    const doomed = await createTournament(api, { name: "Doomed Cup", participantIds: [Ida, Aksel] });
    const results = await Promise.all([
      api.delete(`/backend/tournaments/${doomed.id}`),
      api.post<Tournament>("/backend/tournaments", { name: "Spring Cup", participantIds: [Ida, Aksel] }),
      api.post<Tournament>("/backend/tournaments", { name: "Autumn Cup", participantIds: [Jørgen, Åse] }),
      api.post<Tournament>("/backend/tournaments", { name: "Winter Cup", participantIds: [Ida, Åse] }),
    ]);

    expect(results.map((r) => r.status)).toEqual([200, 201, 201, 201]);
    const stored = (await anonymous.get<Tournament[]>("/backend/tournaments")).body;
    expect(stored.map((t) => t.name).sort()).toEqual(["Autumn Cup", "Spring Cup", "Winter Cup"]);
  });

  it("keeps every group result recorded at the same time, and their games", async () => {
    const ids = Object.values(await addPlayers(api, "Ida", "Aksel", "Jørgen", "Åse", "Kristoffer", "Øystein", "Tobias", "Stian"));
    const t = await createTournament(api, { participantIds: ids, kind: "groups", groupCount: 2 });
    const all = groupMatches(t);
    const results = await Promise.all(all.map((m) => playMatch(api, t, m, m.playerOneId!)));

    expect(results.map((r) => r.status)).toEqual(all.map(() => 200));
    const stored = (await anonymous.get<Tournament>(`/backend/tournaments/${t.id}`)).body;
    expect(groupMatches(stored).every((m) => m.winnerId === m.playerOneId)).toBe(true);
    expect(stored.stage).toBe("knockout");
    expect(knockoutRound(stored, 0).every((m) => m.playerOneId !== null && m.playerTwoId !== null)).toBe(true);
    expect(await matches()).toHaveLength(all.length);
  });

  it("keeps both knockout results recorded at the same time", async () => {
    const { Ida, Aksel, Jørgen, Åse } = await addPlayers(api, "Ida", "Aksel", "Jørgen", "Åse");
    const t = await createTournament(api, { participantIds: [Ida, Aksel, Jørgen, Åse] });
    const semis = knockoutRound(t, 0);
    await Promise.all(semis.map((m) => playMatch(api, t, m, m.playerTwoId!)));

    const final = knockoutRound((await anonymous.get<Tournament>(`/backend/tournaments/${t.id}`)).body, 1)[0];
    expect([final.playerOneId, final.playerTwoId]).toEqual(semis.map((m) => m.playerTwoId));
    expect(await matches()).toHaveLength(2);
  });
});
