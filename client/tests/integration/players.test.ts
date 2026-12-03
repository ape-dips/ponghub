import { beforeEach, describe, expect, it } from "vitest";
import { anonymous, login } from "./harness/api";
import { addPlayers, recordWin } from "./harness/scenario";
import { seedSeasons } from "./harness/seed";
import type { Player } from "@/lib/types";

let api: Awaited<ReturnType<typeof login>>;

beforeEach(async () => {
  seedSeasons([{ id: 1, isActive: true }]);
  api = await login();
});

const names = async () => (await anonymous.get<Player[]>("/backend/players")).body.map((p) => p.name);

describe("roster", () => {
  it("creates players with trimmed names and sequential ids", async () => {
    const pam = await api.post<Player>("/backend/players", { name: "  Pam  " });
    const jim = await api.post<Player>("/backend/players", { name: "Jim" });
    expect(pam.status).toBe(201);
    expect(pam.body).toMatchObject({ id: 1, name: "Pam" });
    expect(jim.body).toMatchObject({ id: 2, name: "Jim" });
    expect(await names()).toEqual(["Pam", "Jim"]);
  });

  it("starts new players at the season's initial rating with an empty record", async () => {
    seedSeasons([{ id: 1, isActive: true, mmr: { initialRating: 1000 } }]);
    const res = await api.post<Player>("/backend/players", { name: "Pam" });
    expect(res.body.seasons["1"]).toMatchObject({ matchesPlayed: 0, wins: 0, losses: 0, finalElo: 1000 });
  });

  it.each([
    [{}, 400],
    [{ name: "" }, 400],
    [{ name: "   " }, 400],
    [{ name: 42 }, 400],
    [{ name: "x".repeat(101) }, 400],
    [{ name: "x".repeat(100) }, 201],
  ])("POST %j -> %i", async (body, status) => {
    expect((await api.post("/backend/players", body)).status).toBe(status);
  });

  it("rejects duplicate names case-insensitively", async () => {
    await addPlayers(api, "Pam");
    const res = await api.post("/backend/players", { name: "pam" });
    expect(res.status).toBe(409);
    expect(await names()).toEqual(["Pam"]);
  });

  it("renames a player", async () => {
    const { Pam } = await addPlayers(api, "Pam");
    const res = await api.put<Player>(`/backend/players/${Pam}`, { name: " Pamela " });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Pamela");
    expect(await names()).toEqual(["Pamela"]);
  });

  it("keeps a player's record across a rename", async () => {
    const { Pam, Jim } = await addPlayers(api, "Pam", "Jim");
    await recordWin(api, Pam, Jim);
    await api.put(`/backend/players/${Pam}`, { name: "Pamela" });
    const pam = (await anonymous.get<Player[]>("/backend/players")).body.find((p) => p.id === Pam)!;
    expect(pam.seasons["1"]).toMatchObject({ wins: 1, losses: 0 });
  });

  it("rejects renames to an empty or taken name, and unknown players", async () => {
    const { Pam } = await addPlayers(api, "Pam", "Jim");
    expect((await api.put(`/backend/players/${Pam}`, { name: "" })).status).toBe(400);
    expect((await api.put(`/backend/players/${Pam}`, { name: "JIM" })).status).toBe(409);
    expect((await api.put(`/backend/players/999`, { name: "Kevin" })).status).toBe(404);
    expect((await api.put(`/backend/players/abc`, { name: "Kevin" })).status).toBe(404);
    expect(await names()).toEqual(["Pam", "Jim"]);
  });

  it("renames keep the 100-character limit that creation enforces (#136)", async () => {
    const { Pam } = await addPlayers(api, "Pam");
    const tooLong = await api.put(`/backend/players/${Pam}`, { name: "x".repeat(101) });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body).toEqual({ error: "Player name must be 100 characters or less" });
    expect((await api.put(`/backend/players/${Pam}`, { name: "x".repeat(100) })).status).toBe(200);
    expect(await names()).toEqual(["x".repeat(100)]);
  });

  it("deletes a player without matches", async () => {
    const { Pam } = await addPlayers(api, "Pam", "Jim");
    expect((await api.delete(`/backend/players/${Pam}`)).status).toBe(204);
    expect(await names()).toEqual(["Jim"]);
  });

  it("refuses to delete a player who has played", async () => {
    const { Pam, Jim } = await addPlayers(api, "Pam", "Jim");
    await recordWin(api, Pam, Jim);
    expect((await api.delete(`/backend/players/${Pam}`)).status).toBe(409);
    expect(await names()).toEqual(["Pam", "Jim"]);
  });

  it("404s when deleting an unknown player", async () => {
    expect((await api.delete(`/backend/players/999`)).status).toBe(404);
  });
});
