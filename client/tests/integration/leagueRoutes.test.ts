import { describe, expect, it, vi } from "vitest";
import { anonymous, login, routes } from "./harness/api";
import { createLeague, signedUp, siteAdmin } from "./harness/leagues";
import { inLeague } from "./harness/leagueRoutes";
import { addPlayers, recordWin } from "./harness/scenario";
import { resetFeatureToggleCache } from "@/lib/featureToggles";
import type { Match, Player, Tournament } from "@/lib/types";

// The league routes per league (#265), by id (#323): /backend/league/<id>/...
// Each league sees only its own players, matches, seasons and tournaments;
// /backend/... and /backend/league/legacy/... are the legacy league.

const toggleOff = () => {
  vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
  resetFeatureToggleCache();
};

const names = (players: Player[]) => players.map((p) => p.name);

/**
 * Michael (site admin) creates Scranton and Stamford, then stops being a site
 * admin: he stays an admin of both. Karen joins Stamford and becomes its admin.
 */
async function twoLeagues() {
  const michael = await siteAdmin();
  const { id: scrantonId } = await createLeague(michael, { name: "Scranton" });
  const { id: stamfordId, inviteCode } = await createLeague(michael, { name: "Stamford" });
  const karen = await signedUp({ email: "karen@dunder.test", name: "Karen", inviteCode });
  await michael.send("PUT", `/backend/leagues/${stamfordId}/members/${(await karen.session()).body.user!.id}`, { role: "admin" });
  vi.stubEnv("PONGHUB_SITE_ADMINS", "");
  return { michael, karen, scrantonId, stamfordId, scranton: inLeague(scrantonId, michael), stamford: inLeague(stamfordId, karen) };
}

describe("tenant isolation", () => {
  it("keeps a league's players and matches out of other leagues and the legacy league", async () => {
    const { scranton, scrantonId, stamfordId } = await twoLeagues();
    expect((await scranton.post<Player>("/backend/players", { name: "Dwight" })).status).toBe(201);
    expect((await scranton.post<Player>("/backend/players", { name: "Jim" })).status).toBe(201);
    const ids = Object.fromEntries((await scranton.get<Player[]>("/backend/players")).body.map((p) => [p.name, p.id]));
    const recorded = await scranton.post<Match>("/backend/matches", { playerOneId: ids.Jim, playerTwoId: ids.Dwight, winnerId: ids.Jim, scores: [11, 7] });
    expect(recorded.status).toBe(201);

    expect(names((await inLeague(scrantonId).get<Player[]>("/backend/players")).body)).toEqual(["Dwight", "Jim"]);
    expect((await inLeague(scrantonId).get<Match[]>("/backend/matches")).body).toHaveLength(1);

    // Only the player Karen got by joining Stamford (#332).
    expect(names((await inLeague(stamfordId).get<Player[]>("/backend/players")).body)).toEqual(["Karen"]);
    expect((await inLeague(stamfordId).get<Match[]>("/backend/matches")).body).toEqual([]);
    expect((await anonymous.get<Player[]>("/backend/players")).body).toEqual([]);
    expect((await anonymous.get<Match[]>("/backend/matches")).body).toEqual([]);
    expect((await inLeague("legacy").get<Player[]>("/backend/players")).body).toEqual([]);
  });

  it("keeps the legacy league's data out of new leagues", async () => {
    const { scrantonId } = await twoLeagues();
    const api = await login();
    const { Jim, Dwight } = await addPlayers(api, "Jim", "Dwight");
    await recordWin(api, Jim, Dwight);

    expect((await inLeague(scrantonId).get<Player[]>("/backend/players")).body).toEqual([]);
    expect((await inLeague(scrantonId).get<Match[]>("/backend/matches")).body).toEqual([]);
    expect((await inLeague(scrantonId).get<{ mostActivePlayer: unknown }>("/backend/stats")).body.mostActivePlayer).toBeNull();
    expect((await anonymous.get<{ mostActivePlayer: unknown }>("/backend/stats")).body.mostActivePlayer).not.toBeNull();
  });

  it("keeps a league's tournaments to itself", async () => {
    const { scranton, scrantonId, stamfordId } = await twoLeagues();
    for (const name of ["Dwight", "Jim", "Pam", "Andy"]) await scranton.post("/backend/players", { name });
    const ids = (await scranton.get<Player[]>("/backend/players")).body.map((p) => p.id);
    const created = await scranton.post<Tournament>("/backend/tournaments", { name: "Scranton Cup", participantIds: ids });
    expect(created.status).toBe(201);

    expect((await inLeague(scrantonId).get<Tournament[]>("/backend/tournaments")).body.map((t) => t.name)).toEqual(["Scranton Cup"]);
    expect((await inLeague(scrantonId).get<Tournament>(`/backend/tournaments/${created.body.id}`)).body.name).toBe("Scranton Cup");
    expect((await inLeague(stamfordId).get<Tournament[]>("/backend/tournaments")).body).toEqual([]);
    expect((await inLeague(stamfordId).get(`/backend/tournaments/${created.body.id}`)).status).toBe(404);
    expect((await anonymous.get<Tournament[]>("/backend/tournaments")).body).toEqual([]);
  });

  it("gives each league its own seasons", async () => {
    const { scrantonId } = await twoLeagues();
    const season = await inLeague(scrantonId).get<{ id: number; isActive: boolean }>("/backend/seasons/current");
    expect(season.status).toBe(200);
    expect(season.body).toMatchObject({ id: 1, isActive: true });
    expect((await inLeague(scrantonId).get<unknown[]>("/backend/seasons")).body).toHaveLength(1);
  });

  it("refuses another league's admin with 403, and changes nothing", async () => {
    const { karen, scrantonId, stamfordId } = await twoLeagues();
    const asKaren = inLeague(scrantonId, karen);
    const res = await asKaren.post("/backend/players", { name: "Dwight" });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Only league admins can do that" });
    expect((await inLeague(scrantonId).get<Player[]>("/backend/players")).body).toEqual([]);

    // In her own league the same write works.
    expect((await inLeague(stamfordId, karen).post("/backend/players", { name: "Dwight" })).status).toBe(201);
  });

  it("refuses the shared-code token in a new league with 403", async () => {
    const { scrantonId } = await twoLeagues();
    const api = await login();
    const res = await api.post(`/backend/league/${scrantonId}/players`, { name: "Dwight" });
    expect(res.status).toBe(403);
    expect((await inLeague(scrantonId).get<Player[]>("/backend/players")).body).toEqual([]);
  });
});

describe("finding the league", () => {
  it("answers 404 for an unknown id, for reads and writes", async () => {
    const michael = await siteAdmin();
    const res = await inLeague("nowhere").get("/backend/players");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "League not found" });
    expect((await inLeague("nowhere", michael).post("/backend/players", { name: "Dwight" })).status).toBe(404);
  });

  it("addresses a league by its id, never its name or an old slug", async () => {
    const { scrantonId } = await twoLeagues();
    expect((await inLeague(scrantonId).get("/backend/players")).status).toBe(200);
    for (const address of ["scranton", "Scranton", "office"]) {
      expect((await inLeague(address).get("/backend/players")).status).toBe(404);
    }
    // The slug trees are gone: /backend/group/<slug>/... and /backend/groups/... (#323).
    expect(routes.map((r) => r.pattern).filter((p) => /^\/backend\/groups?\//.test(p))).toEqual([]);
  });

  it("asks for credentials before saying whether a league exists", async () => {
    expect((await inLeague("nowhere").post("/backend/players", { name: "Dwight" })).status).toBe(401);
  });

  it("serves the legacy league at /backend/league/legacy, the same data as /backend", async () => {
    const api = await login();
    const { Jim, Dwight } = await addPlayers(api, "Jim", "Dwight");
    await recordWin(api, Jim, Dwight);

    for (const path of ["/backend/players", "/backend/matches", "/backend/seasons", "/backend/seasons/current", "/backend/stats", "/backend/tournaments", `/backend/players/${Jim}/matchups`, `/backend/matchup?player_one=${Jim}&player_two=${Dwight}`]) {
      const legacy = await anonymous.get(path);
      const twin = await inLeague("legacy").get(path);
      expect({ path, status: twin.status, body: twin.body }).toEqual({ path, status: legacy.status, body: legacy.body });
    }
  });

  it("lets the shared-code token write to /backend/league/legacy, like /backend", async () => {
    const api = await login();
    expect((await api.post("/backend/league/legacy/players", { name: "Dwight" })).status).toBe(201);
    expect(names((await anonymous.get<Player[]>("/backend/players")).body)).toEqual(["Dwight"]);
  });
});

describe("with the accounts toggle off", () => {
  it("hides every league route with 404, and leaves /backend as it was", async () => {
    const api = await login();
    await addPlayers(api, "Dwight");
    toggleOff();

    expect((await inLeague("legacy").get("/backend/players")).status).toBe(404);
    expect((await api.post("/backend/league/legacy/players", { name: "Jim" })).status).toBe(404);
    expect((await inLeague("legacy").post("/backend/players", { name: "Jim" })).status).toBe(404);

    expect(names((await anonymous.get<Player[]>("/backend/players")).body)).toEqual(["Dwight"]);
    expect((await api.post("/backend/players", { name: "Jim" })).status).toBe(201);
    expect((await anonymous.post("/backend/players", { name: "Pam" })).status).toBe(401);
  });
});
