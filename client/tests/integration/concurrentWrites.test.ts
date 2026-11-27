// Every write is a load-modify-save of a whole list, so two writes that
// overlap must not lose each other's change (#140). These fire requests at
// the same time and check that every change survives.
import { beforeEach, describe, expect, it } from "vitest";
import { anonymous, login } from "./harness/api";
import { addPlayers, recordWin, seasonStats } from "./harness/scenario";
import { seedSeasons } from "./harness/seed";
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
    const names = ["Kevin", "Oscar", "Angela", "Toby"];
    const results = await Promise.all(names.map((name) => api.post<Player>("/backend/players", { name })));

    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(results.map((r) => r.body.id).sort()).toEqual([1, 2, 3, 4]);
    expect((await players()).map((p) => p.name).sort()).toEqual([...names].sort());
  });

  it("creates a name only once when it is submitted twice at the same time", async () => {
    const results = await Promise.all([
      api.post("/backend/players", { name: "Kevin" }),
      api.post("/backend/players", { name: "kevin" }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await players()).toHaveLength(1);
  });

  it("keeps a rename and a match recorded at the same time", async () => {
    const { Pam, Jim } = await addPlayers(api, "Pam", "Jim");
    const [rename] = await Promise.all([
      api.put(`/backend/players/${Pam}`, { name: "Pamela" }),
      recordWin(api, Pam, Jim),
    ]);

    expect(rename.status).toBe(200);
    expect((await players()).map((p) => p.name)).toEqual(["Pamela", "Jim"]);
    expect(await matches()).toHaveLength(1);
    expect((await seasonStats()).get(Pam)).toMatchObject({ wins: 1, losses: 0 });
  });

  it("keeps a new player and a match recorded at the same time", async () => {
    const { Pam, Jim } = await addPlayers(api, "Pam", "Jim");
    const [created] = await Promise.all([
      api.post<Player>("/backend/players", { name: "Dwight" }),
      recordWin(api, Pam, Jim),
    ]);

    expect(created.body).toMatchObject({ id: 3, name: "Dwight" });
    expect((await players()).map((p) => p.name)).toEqual(["Pam", "Jim", "Dwight"]);
    expect(await matches()).toHaveLength(1);
  });

  it("keeps every tournament created at the same time, each with its own id", async () => {
    const { Pam, Jim, Dwight, Angela } = await addPlayers(api, "Pam", "Jim", "Dwight", "Angela");
    const results = await Promise.all([
      api.post<Tournament>("/backend/tournaments", { name: "Spring Cup", participantIds: [Pam, Jim] }),
      api.post<Tournament>("/backend/tournaments", { name: "Autumn Cup", participantIds: [Dwight, Angela] }),
    ]);

    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(2);
    const stored = (await anonymous.get<Tournament[]>("/backend/tournaments")).body;
    expect(stored.map((t) => t.name).sort()).toEqual(["Autumn Cup", "Spring Cup"]);
  });
});
