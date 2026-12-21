import { describe, expect, it, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { browser } from "./harness/accounts";
import {
  createLeague,
  deleteLeague,
  invite,
  join,
  members,
  memberships,
  renameLeague,
  setRole,
  signedUp,
  siteAdmin,
  userId,
} from "./harness/leagues";
import { inLeague } from "./harness/leagueRoutes";
import { groupData, groupKeys, memberIndex, storedGroups, storedMemberships } from "./harness/seed";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// A league's own settings (#326): its admins and site admins rename it, and
// only site admins delete it, never the legacy league.

const NORA = { email: "nora@nordlys.test", name: "Nora" };
const HENRIK = { email: "henrik@nordlys.test", name: "Henrik" };

/** Lars (site admin) creates Harstad and Narvik; Nora is a member of Harstad, Henrik an admin of Narvik. */
async function twoLeagues() {
  const lars = await siteAdmin();
  const harstad = await createLeague(lars);
  const narvik = await createLeague(lars, { name: "Narvik" });
  const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
  const henrik = await signedUp({ ...HENRIK, inviteCode: narvik.inviteCode }, "203.0.113.31");
  await setRole(lars, narvik.id, await userId(henrik), "admin");
  return { lars, harstad, narvik, nora, henrik };
}

/** A league admin who isn't a site admin: Lars created Harstad, then stopped being a site admin. */
async function harstadAdmin() {
  const lars = await siteAdmin();
  const harstad = await createLeague(lars);
  vi.stubEnv("PONGHUB_SITE_ADMINS", "");
  return { lars, harstad };
}

describe("while the accounts toggle is off (production)", () => {
  it.each(["PATCH", "DELETE"] as const)("%s /backend/leagues/[league] doesn't exist", async (method) => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await lars.send(method, `/backend/leagues/${harstad.id}`, { name: "Bodø", confirm: "Harstad" });

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(storedGroups()).toEqual([expect.objectContaining({ id: harstad.id, name: "Harstad" })]);
  });
});

describe("renaming a league", () => {
  it("needs a session, and refuses a rename from another site", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    expect((await renameLeague(browser(), harstad.id, "Bodø")).status).toBe(401);
    const res = await lars.send("PATCH", `/backend/leagues/${harstad.id}`, { name: "Bodø" }, { Origin: "https://evil.test" });
    expect(res.status).toBe(403);
    expect(storedGroups()).toEqual([expect.objectContaining({ name: "Harstad" })]);
  });

  it("answers 404 for a league that doesn't exist", async () => {
    const lars = await siteAdmin();
    expect((await renameLeague(lars, "nowhere", "Bodø")).status).toBe(404);
  });

  it("is for the league's admins and site admins, not its members or other leagues' admins", async () => {
    const { lars, harstad, narvik, nora, henrik } = await twoLeagues();

    for (const who of [nora, henrik]) {
      const res = await renameLeague(who, harstad.id, "Bodø");
      expect(res.status).toBe(403);
      expect(res.body.error).toBe("Only the league's admins can do that");
    }
    expect((await renameLeague(henrik, narvik.id, "Narvik IL")).body).toEqual({ league: { id: narvik.id, name: "Narvik IL" } });
    // Lars is a site admin, and an admin of Harstad only because he created it; Narvik too.
    vi.stubEnv("PONGHUB_SITE_ADMINS", "");
    const eirik = await signedUp({ email: "eirik@nordlys.test", name: "Eirik" }, "203.0.113.32");
    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${await userId(eirik)}`);
    expect((await renameLeague(eirik, harstad.id, "Bodø")).body).toEqual({ league: { id: harstad.id, name: "Bodø" } });
    expect((await renameLeague(lars, harstad.id, "Harstad")).status).toBe(200);
  });

  it("trims the name, keeps the id and invite code, and members see the new name", async () => {
    const { lars, harstad, nora } = await twoLeagues();

    const res = await renameLeague(lars, harstad.id, "  Harstad Bordtennis  ");

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({ league: { id: harstad.id, name: "Harstad Bordtennis" } });
    expect(storedGroups()).toEqual([
      { ...harstad, keyPrefix: `g:${harstad.id}:`, name: "Harstad Bordtennis" },
      expect.objectContaining({ name: "Narvik" }),
    ]);
    expect(await memberships(nora)).toEqual([{ leagueId: harstad.id, name: "Harstad Bordtennis", role: "member", playerId: expect.any(Number) }]);
    expect((await invite(lars, harstad.id)).body.inviteCode).toBe(harstad.inviteCode);
  });

  it("refuses an empty name, a name over 60 characters and one another league has", async () => {
    const { lars, harstad } = await twoLeagues();

    expect((await renameLeague(lars, harstad.id, "   ")).body.error).toBe("Enter the league's name");
    expect((await renameLeague(lars, harstad.id, 42)).status).toBe(400);
    expect((await renameLeague(lars, harstad.id, "x".repeat(61))).body.error).toBe("League names can be at most 60 characters");
    const taken = await renameLeague(lars, harstad.id, "narvik");
    expect(taken.status).toBe(400);
    expect(taken.body.error).toBe("There's already a league called Narvik");
    const legacy = await renameLeague(lars, harstad.id, "TROMSØ");
    expect(legacy.body.error).toBe("There's already a league called Tromsø");
    expect(storedGroups()).toEqual([expect.objectContaining({ name: "Harstad" }), expect.objectContaining({ name: "Narvik" })]);
  });

  it("can change only the case of the league's own name", async () => {
    const { lars, harstad } = await harstadAdmin();
    expect((await renameLeague(lars, harstad.id, "HARSTAD")).body).toEqual({ league: { id: harstad.id, name: "HARSTAD" } });
  });

  it("stores the legacy league's record with the new name, and the shared code still joins it", async () => {
    const lars = await siteAdmin();

    const res = await renameLeague(lars, "legacy", "Kontoret");

    expect(res.body).toEqual({ league: { id: "legacy", name: "Kontoret" } });
    expect(storedGroups()).toEqual([{ id: "legacy", keyPrefix: "", name: "Kontoret", inviteCode: null, createdAt: null }]);
    expect((await invite(lars, "legacy")).body).toEqual({ inviteCode: SHARED_SECRET, sharedCode: true });
    const nora = await signedUp(NORA);
    expect((await join(nora, SHARED_SECRET)).body).toMatchObject({ league: { leagueId: "legacy", name: "Kontoret" } });
  });
});

describe("deleting a league", () => {
  it("needs a session, and refuses a delete from another site", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    expect((await deleteLeague(browser(), harstad.id, "Harstad")).status).toBe(401);
    const res = await lars.send("DELETE", `/backend/leagues/${harstad.id}`, { confirm: "Harstad" }, { Origin: "https://evil.test" });
    expect(res.status).toBe(403);
    expect(storedGroups()).toEqual([expect.objectContaining({ id: harstad.id })]);
  });

  it("answers 404 for a league that doesn't exist", async () => {
    expect((await deleteLeague(await siteAdmin(), "nowhere", "Nowhere")).status).toBe(404);
  });

  it("is for site admins only, not the league's own admins", async () => {
    const { lars, harstad } = await harstadAdmin();
    const res = await deleteLeague(lars, harstad.id, "Harstad");
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Only site admins can delete a league");
    expect(storedGroups()).toEqual([expect.objectContaining({ id: harstad.id })]);
  });

  it("never deletes the legacy league", async () => {
    const lars = await siteAdmin();
    const res = await deleteLeague(lars, "legacy", "Tromsø");
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("Tromsø can't be deleted");
    expect(storedGroups()).toBeUndefined();
  });

  it("needs the league's name typed to confirm", async () => {
    const { lars, harstad } = await twoLeagues();
    for (const confirm of [undefined, "", "harstad", "Narvik"]) {
      const res = await deleteLeague(lars, harstad.id, confirm);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Type the league's name to confirm");
    }
    expect(groupData(harstad.id).seasons).toHaveLength(1);
  });

  it("deletes the league, its data and its memberships, and leaves other leagues alone", async () => {
    const { lars, harstad, narvik, nora, henrik } = await twoLeagues();
    const harstadApi = inLeague(harstad.id, lars);
    expect((await harstadApi.post("/backend/players", { name: "Ola" })).status).toBe(201);
    expect(groupKeys(harstad.id)).toEqual([`g:${harstad.id}:players`, `g:${harstad.id}:seasons`]);
    const narvikApi = inLeague(narvik.id, henrik);
    expect((await narvikApi.post("/backend/players", { name: "Kari" })).status).toBe(201);
    expect(await join(nora, narvik.inviteCode)).toMatchObject({ status: 200 });

    const res = await deleteLeague(lars, harstad.id, " Harstad ");

    expect(res.status).toBe(204);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(storedGroups()).toEqual([expect.objectContaining({ id: narvik.id })]);
    expect(groupKeys(harstad.id)).toEqual([]);
    expect(memberIndex(harstad.id)).toBeUndefined();
    expect(await memberships(nora)).toEqual([{ leagueId: narvik.id, name: "Narvik", role: "member", playerId: expect.any(Number) }]);
    expect((await memberships(lars))?.map((m) => m.leagueId)).toEqual([narvik.id]);
    expect(storedMemberships(await userId(nora))).toEqual([{ groupId: narvik.id, role: "member", playerId: expect.any(Number), createdForAccount: true }]);

    expect((await harstadApi.get("/backend/players")).status).toBe(404);
    expect((await members(lars, harstad.id)).status).toBe(404);
    const late = await signedUp({ email: "sindre@nordlys.test", name: "Sindre" }, "203.0.113.33");
    expect((await join(late, harstad.inviteCode)).status).toBe(400);

    // Henrik and Nora got their players by joining Narvik (#332).
    expect((groupData(narvik.id).players as { name: string }[]).map((p) => p.name)).toEqual(["Henrik", "Kari", "Nora"]);
    expect((await members(henrik, narvik.id)).body.members?.map((m) => m.name)).toEqual(["Lars", "Henrik", "Nora"]);
  });
});
