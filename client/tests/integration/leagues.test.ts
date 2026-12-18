import { describe, expect, it, vi } from "vitest";
import { anonymous, login, request } from "./harness/api";
import { NORA, browser } from "./harness/accounts";
import { LARS, createLeague, memberships, siteAdmin } from "./harness/leagues";
import { addPlayers, recordWin } from "./harness/scenario";
import { dropMemberships, groupData, seedGroups, seedSeasons, setMembership, storedGroups } from "./harness/seed";
import { inLeague } from "./harness/leagueRoutes";
import { resetFeatureToggleCache } from "@/lib/featureToggles";
import { DEFAULT_MMR_CONFIG } from "@/lib/config";

// The league registry and site admins (#262, #323). Each league has its own
// namespace and is addressed by its id, with only a display name; the legacy
// league exists without being stored.

describe("while the accounts toggle is off (production)", () => {
  it.each(["/backend/leagues", "/backend/leagues/join"])("POST %s doesn't exist", async (path) => {
    const lars = await siteAdmin();
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await lars.post(path, { name: "Harstad", code: "integration-secret" });

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(storedGroups()).toBeUndefined();
  });
});

describe("creating a league", () => {
  it("needs a session", async () => {
    const res = await browser().post("/backend/leagues", { name: "Harstad" });
    expect(res.status).toBe(401);
  });

  it("is for site admins only", async () => {
    const nora = browser();
    await nora.signUp();
    const res = await nora.post("/backend/leagues", { name: "Harstad" });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Only site admins can create leagues" });
    expect(storedGroups()).toBeUndefined();
  });

  it("never takes an email address as a site admin, since nobody verifies them", async () => {
    const nora = browser();
    await nora.signUp();
    vi.stubEnv("PONGHUB_SITE_ADMINS", `${NORA.email},email:${NORA.email},user:,github:abc`);

    expect((await nora.post("/backend/leagues", { name: "Harstad" })).status).toBe(403);
    expect((await nora.session()).body.user?.siteAdmin).toBe(false);
  });

  it("creates the league with an invite code, and makes its creator the admin", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    const lars = await siteAdmin();
    const res = await lars.post("/backend/leagues", { name: "  Harstad Branch " });

    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const league = (res.body as { league: { id: string; inviteCode: string } }).league;
    expect(res.body).toEqual({
      league: {
        id: expect.stringMatching(/^[a-z0-9]{12}$/),
        name: "Harstad Branch",
        inviteCode: expect.stringMatching(/^[a-z2-9]{10}$/),
        createdAt: "2026-12-10T12:00:00.000Z",
      },
    });
    expect(await memberships(lars)).toEqual([
      { leagueId: league.id, name: "Harstad Branch", role: "admin" },
    ]);
    expect((await lars.session()).body.user?.siteAdmin).toBe(true);
  });

  it("starts the league's own season 1 in its namespace, and leaves today's league alone", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    seedSeasons([{ id: 1, isActive: false }, { id: 2, isActive: true }]);
    const api = await login();
    const { Nora, Henrik } = await addPlayers(api, "Nora", "Henrik");
    await recordWin(api, Nora, Henrik);
    const before = await Promise.all(["/backend/seasons", "/backend/players", "/backend/matches"].map((p) => anonymous.get(p)));

    const group = await createLeague(await siteAdmin());

    expect(groupData(group.id)).toEqual({
      seasons: [
        { id: 1, name: null, startDate: "2026-12-10T12:00:00.000Z", endDate: null, isActive: true, mmr: DEFAULT_MMR_CONFIG },
      ],
      players: undefined,
      matches: undefined,
      tournaments: undefined,
    });
    const after = await Promise.all(["/backend/seasons", "/backend/players", "/backend/matches"].map((p) => anonymous.get(p)));
    expect(after.map((r) => r.body)).toEqual(before.map((r) => r.body));
  });

  it("gives each league its own id, namespace and invite code", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const narvik = await createLeague(lars, { name: "Narvik" });

    expect(narvik.id).not.toBe(harstad.id);
    expect(narvik.inviteCode).not.toBe(harstad.inviteCode);
    expect(groupData(narvik.id).seasons).toHaveLength(1);
    expect(storedGroups()).toEqual([
      { ...harstad, keyPrefix: `g:${harstad.id}:` },
      { ...narvik, keyPrefix: `g:${narvik.id}:` },
    ]);
  });

  it.each([
    [{}, 400, "Enter the league's name"],
    [{ name: "  " }, 400, "Enter the league's name"],
    [{ name: 42 }, 400, "Enter the league's name"],
    [{ name: "n".repeat(61) }, 400, "League names can be at most 60 characters"],
    [{ name: "tromsø" }, 400, "There's already a league called Tromsø"],
    [{ name: " TROMSØ " }, 400, "There's already a league called Tromsø"],
  ])("rejects %j", async (body, status, error) => {
    const res = await (await siteAdmin()).post("/backend/leagues", body);
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ error });
    expect(storedGroups()).toBeUndefined();
  });

  it("refuses a name another league has, ignoring case", async () => {
    const lars = await siteAdmin();
    await createLeague(lars, { name: "Harstad Branch" });
    const res = await lars.post("/backend/leagues", { name: "harstad branch" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "There's already a league called Harstad Branch" });
    expect(storedGroups()).toHaveLength(1);
  });

  it("takes no slug: one sent along is ignored", async () => {
    const lars = await siteAdmin();
    const res = await lars.post("/backend/leagues", { name: "Harstad", slug: "harstad" });

    expect(res.status).toBe(201);
    expect(Object.keys((res.body as { league: object }).league).sort()).toEqual(["createdAt", "id", "inviteCode", "name"]);
    expect(JSON.stringify(storedGroups())).not.toContain("slug");
  });

  it("refuses a body that isn't JSON, and a page on another site", async () => {
    const lars = await siteAdmin();
    expect((await lars.send("POST", "/backend/leagues", "not json")).status).toBe(400);
    const cookie = lars.cookie!;
    const evil = await request("POST", "http://localhost/backend/leagues", {
      body: { name: "Harstad" },
      headers: { Origin: "https://evil.test", Cookie: cookie },
    });
    expect(evil.status).toBe(403);
    expect(storedGroups()).toBeUndefined();
  });
});

describe("the registry", () => {
  it("still loads a league stored with a slug before #323, and drops the slug", async () => {
    const lars = await siteAdmin();
    const stored = { id: "harstad1", keyPrefix: "g:harstad1:", slug: "harstad", name: "Harstad", inviteCode: "abcdefghjk", createdAt: "2026-12-10T12:00:00.000Z" };
    seedGroups([stored]);
    const larsId = (await lars.session()).body.user!.id;
    setMembership(larsId, "harstad1", "admin");

    expect(await memberships(lars)).toEqual([{ leagueId: "harstad1", name: "Harstad", role: "admin" }]);
    expect((await inLeague("harstad1").get("/backend/seasons")).status).toBe(200);

    await createLeague(lars, { name: "Narvik" });
    expect((storedGroups() as object[])[0]).toEqual({ id: "harstad1", keyPrefix: "g:harstad1:", name: "Harstad", inviteCode: "abcdefghjk", createdAt: "2026-12-10T12:00:00.000Z" });
  });

  it("refuses to load a league whose key prefix could reach another league's data", async () => {
    const lars = await siteAdmin();
    const base = { name: "Harstad", inviteCode: "abcdefghjk", createdAt: "2026-12-10T12:00:00.000Z" };
    for (const bad of [
      { ...base, id: "harstad1", keyPrefix: "" },
      { ...base, id: "harstad1", keyPrefix: "g:other:" },
      { ...base, id: "legacy", keyPrefix: "g:legacy:" },
      { ...base, id: "Bad:id", keyPrefix: "g:Bad:id:" },
    ]) {
      seedGroups([bad]);
      const res = await lars.session();
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain("abcdefghjk");
    }
  });
});

describe("the session", () => {
  it("shows each league's id, name and role, never an invite code or a hash", async () => {
    const lars = await siteAdmin();
    const league = await createLeague(lars);
    const res = await lars.session();

    expect(res.body).toEqual({
      user: {
        id: expect.any(String),
        name: LARS.name,
        email: LARS.email,
        siteAdmin: true,
        memberships: [{ leagueId: league.id, name: "Harstad", role: "admin" }],
      },
    });
    expect(JSON.stringify(res.body)).not.toContain(league.inviteCode);
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|scrypt|inviteCode|keyPrefix|tokenVersion/);
  });

  it("loads an account saved before leagues as having none", async () => {
    const nora = browser();
    const { body } = await nora.signUp();
    dropMemberships(body.user!.id);

    expect(await memberships(nora)).toEqual([]);
    expect((await nora.signIn()).status).toBe(200);
    expect(await memberships(nora)).toEqual([]);
  });
});
