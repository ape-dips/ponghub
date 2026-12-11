import { describe, expect, it, vi } from "vitest";
import { anonymous, login } from "./harness/api";
import { createGroup, signedUp, siteAdmin } from "./harness/groups";
import { inGroup } from "./harness/groupRoutes";
import { addPlayers, recordWin } from "./harness/scenario";
import { resetFeatureToggleCache } from "@/lib/featureToggles";
import type { Match, Player, Tournament } from "@/lib/types";

// The league routes per group (#265): /backend/group/<slug>/... Each group sees
// only its own players, matches, seasons and tournaments; /backend/... and
// /backend/group/office/... are the legacy group.

const toggleOff = () => {
  vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
  resetFeatureToggleCache();
};

const names = (players: Player[]) => players.map((p) => p.name);

/**
 * Michael (site admin) creates Scranton and Stamford, then stops being a site
 * admin: he stays an admin of both. Karen joins Stamford and becomes its admin.
 */
async function twoGroups() {
  const michael = await siteAdmin();
  await createGroup(michael, { name: "Scranton", slug: "scranton" });
  const stamford = await createGroup(michael, { name: "Stamford", slug: "stamford" });
  const karen = await signedUp({ email: "karen@dunder.test", name: "Karen", inviteCode: stamford.inviteCode });
  await michael.send("PUT", `/backend/groups/stamford/members/${(await karen.session()).body.user!.id}`, { role: "admin" });
  vi.stubEnv("PONGHUB_SITE_ADMINS", "");
  return { michael, karen, scranton: inGroup("scranton", michael), stamford: inGroup("stamford", karen) };
}

describe("tenant isolation", () => {
  it("keeps a group's players and matches out of other groups and the legacy group", async () => {
    const { scranton } = await twoGroups();
    expect((await scranton.post<Player>("/backend/players", { name: "Dwight" })).status).toBe(201);
    expect((await scranton.post<Player>("/backend/players", { name: "Jim" })).status).toBe(201);
    const ids = Object.fromEntries((await scranton.get<Player[]>("/backend/players")).body.map((p) => [p.name, p.id]));
    const recorded = await scranton.post<Match>("/backend/matches", { playerOneId: ids.Jim, playerTwoId: ids.Dwight, winnerId: ids.Jim, scores: [11, 7] });
    expect(recorded.status).toBe(201);

    expect(names((await inGroup("scranton").get<Player[]>("/backend/players")).body)).toEqual(["Dwight", "Jim"]);
    expect((await inGroup("scranton").get<Match[]>("/backend/matches")).body).toHaveLength(1);

    expect((await inGroup("stamford").get<Player[]>("/backend/players")).body).toEqual([]);
    expect((await inGroup("stamford").get<Match[]>("/backend/matches")).body).toEqual([]);
    expect((await anonymous.get<Player[]>("/backend/players")).body).toEqual([]);
    expect((await anonymous.get<Match[]>("/backend/matches")).body).toEqual([]);
    expect((await inGroup("office").get<Player[]>("/backend/players")).body).toEqual([]);
  });

  it("keeps the legacy group's data out of new groups", async () => {
    await twoGroups();
    const api = await login();
    const { Jim, Dwight } = await addPlayers(api, "Jim", "Dwight");
    await recordWin(api, Jim, Dwight);

    expect((await inGroup("scranton").get<Player[]>("/backend/players")).body).toEqual([]);
    expect((await inGroup("scranton").get<Match[]>("/backend/matches")).body).toEqual([]);
    expect((await inGroup("scranton").get<{ mostActivePlayer: unknown }>("/backend/stats")).body.mostActivePlayer).toBeNull();
    expect((await anonymous.get<{ mostActivePlayer: unknown }>("/backend/stats")).body.mostActivePlayer).not.toBeNull();
  });

  it("keeps a group's tournaments to itself", async () => {
    const { scranton } = await twoGroups();
    for (const name of ["Dwight", "Jim", "Pam", "Andy"]) await scranton.post("/backend/players", { name });
    const ids = (await scranton.get<Player[]>("/backend/players")).body.map((p) => p.id);
    const created = await scranton.post<Tournament>("/backend/tournaments", { name: "Scranton Cup", participantIds: ids });
    expect(created.status).toBe(201);

    expect((await inGroup("scranton").get<Tournament[]>("/backend/tournaments")).body.map((t) => t.name)).toEqual(["Scranton Cup"]);
    expect((await inGroup("scranton").get<Tournament>(`/backend/tournaments/${created.body.id}`)).body.name).toBe("Scranton Cup");
    expect((await inGroup("stamford").get<Tournament[]>("/backend/tournaments")).body).toEqual([]);
    expect((await inGroup("stamford").get(`/backend/tournaments/${created.body.id}`)).status).toBe(404);
    expect((await anonymous.get<Tournament[]>("/backend/tournaments")).body).toEqual([]);
  });

  it("gives each group its own seasons", async () => {
    await twoGroups();
    const season = await inGroup("scranton").get<{ id: number; isActive: boolean }>("/backend/seasons/current");
    expect(season.status).toBe(200);
    expect(season.body).toMatchObject({ id: 1, isActive: true });
    expect((await inGroup("scranton").get<unknown[]>("/backend/seasons")).body).toHaveLength(1);
  });

  it("refuses another group's admin with 403, and changes nothing", async () => {
    const { karen } = await twoGroups();
    const asKaren = inGroup("scranton", karen);
    const res = await asKaren.post("/backend/players", { name: "Dwight" });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Only group admins can do that" });
    expect((await inGroup("scranton").get<Player[]>("/backend/players")).body).toEqual([]);

    // In her own group the same write works.
    expect((await inGroup("stamford", karen).post("/backend/players", { name: "Dwight" })).status).toBe(201);
  });

  it("refuses the shared-code token in a new group with 403", async () => {
    await twoGroups();
    const api = await login();
    const res = await api.post(`/backend/group/scranton/players`, { name: "Dwight" });
    expect(res.status).toBe(403);
    expect((await inGroup("scranton").get<Player[]>("/backend/players")).body).toEqual([]);
  });
});

describe("group resolution", () => {
  it("answers 404 for an unknown slug, for reads and writes", async () => {
    const michael = await siteAdmin();
    const res = await inGroup("nowhere").get("/backend/players");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Group not found" });
    expect((await inGroup("nowhere", michael).post("/backend/players", { name: "Dwight" })).status).toBe(404);
  });

  it("asks for credentials before saying whether a group exists", async () => {
    expect((await inGroup("nowhere").post("/backend/players", { name: "Dwight" })).status).toBe(401);
  });

  it("serves the legacy group at /backend/group/office, the same data as /backend", async () => {
    const api = await login();
    const { Jim, Dwight } = await addPlayers(api, "Jim", "Dwight");
    await recordWin(api, Jim, Dwight);

    for (const path of ["/backend/players", "/backend/matches", "/backend/seasons", "/backend/seasons/current", "/backend/stats", "/backend/tournaments", `/backend/players/${Jim}/matchups`, `/backend/matchup?player_one=${Jim}&player_two=${Dwight}`]) {
      const legacy = await anonymous.get(path);
      const office = await inGroup("office").get(path);
      expect({ path, status: office.status, body: office.body }).toEqual({ path, status: legacy.status, body: legacy.body });
    }
  });

  it("lets the shared-code token write to /backend/group/office, like /backend", async () => {
    const api = await login();
    expect((await api.post("/backend/group/office/players", { name: "Dwight" })).status).toBe(201);
    expect(names((await anonymous.get<Player[]>("/backend/players")).body)).toEqual(["Dwight"]);
  });
});

describe("with the accounts toggle off", () => {
  it("hides every group route with 404, and leaves /backend as it was", async () => {
    const api = await login();
    await addPlayers(api, "Dwight");
    toggleOff();

    expect((await inGroup("office").get("/backend/players")).status).toBe(404);
    expect((await api.post("/backend/group/office/players", { name: "Jim" })).status).toBe(404);
    expect((await inGroup("office").post("/backend/players", { name: "Jim" })).status).toBe(404);

    expect(names((await anonymous.get<Player[]>("/backend/players")).body)).toEqual(["Dwight"]);
    expect((await api.post("/backend/players", { name: "Jim" })).status).toBe(201);
    expect((await anonymous.post("/backend/players", { name: "Pam" })).status).toBe(401);
  });
});
