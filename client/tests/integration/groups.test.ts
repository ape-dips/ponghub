import { describe, expect, it, vi } from "vitest";
import { anonymous, login, request } from "./harness/api";
import { NORA, browser } from "./harness/accounts";
import { LARS, createGroup, memberships, siteAdmin } from "./harness/groups";
import { addPlayers, recordWin } from "./harness/scenario";
import { dropMemberships, groupData, seedGroups, seedSeasons, storedGroups } from "./harness/seed";
import { resetFeatureToggleCache } from "@/lib/featureToggles";
import { DEFAULT_MMR_CONFIG } from "@/lib/config";

// The group registry and site admins (#262). Each group is its own league in
// its own namespace; today's league is the legacy group, which exists without
// being stored.

describe("while the accounts toggle is off (production)", () => {
  it.each(["/backend/groups", "/backend/groups/join"])("POST %s doesn't exist", async (path) => {
    const lars = await siteAdmin();
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await lars.post(path, { name: "Harstad", slug: "harstad", code: "integration-secret" });

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(storedGroups()).toBeUndefined();
  });
});

describe("creating a group", () => {
  it("needs a session", async () => {
    const res = await browser().post("/backend/groups", { name: "Harstad", slug: "harstad" });
    expect(res.status).toBe(401);
  });

  it("is for site admins only", async () => {
    const nora = browser();
    await nora.signUp();
    const res = await nora.post("/backend/groups", { name: "Harstad", slug: "harstad" });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Only site admins can create groups" });
    expect(storedGroups()).toBeUndefined();
  });

  it("never takes an email address as a site admin, since nobody verifies them", async () => {
    const nora = browser();
    await nora.signUp();
    vi.stubEnv("PONGHUB_SITE_ADMINS", `${NORA.email},email:${NORA.email},user:,github:abc`);

    expect((await nora.post("/backend/groups", { name: "Harstad", slug: "harstad" })).status).toBe(403);
    expect((await nora.session()).body.user?.siteAdmin).toBe(false);
  });

  it("creates the group with an invite code, and makes its creator the admin", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    const lars = await siteAdmin();
    const res = await lars.post("/backend/groups", { name: "  Harstad Branch ", slug: "harstad" });

    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const group = (res.body as { group: { id: string; inviteCode: string } }).group;
    expect(res.body).toEqual({
      group: {
        id: expect.stringMatching(/^[a-z0-9]{12}$/),
        slug: "harstad",
        name: "Harstad Branch",
        inviteCode: expect.stringMatching(/^[a-z2-9]{10}$/),
        createdAt: "2026-12-10T12:00:00.000Z",
      },
    });
    expect(await memberships(lars)).toEqual([
      { groupId: group.id, slug: "harstad", name: "Harstad Branch", role: "admin" },
    ]);
    expect((await lars.session()).body.user?.siteAdmin).toBe(true);
  });

  it("starts the group's own season 1 in its namespace, and leaves today's league alone", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    seedSeasons([{ id: 1, isActive: false }, { id: 2, isActive: true }]);
    const api = await login();
    const { Nora, Henrik } = await addPlayers(api, "Nora", "Henrik");
    await recordWin(api, Nora, Henrik);
    const before = await Promise.all(["/backend/seasons", "/backend/players", "/backend/matches"].map((p) => anonymous.get(p)));

    const group = await createGroup(await siteAdmin());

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

  it("gives each group its own id, namespace and invite code", async () => {
    const lars = await siteAdmin();
    const harstad = await createGroup(lars);
    const narvik = await createGroup(lars, { name: "Narvik", slug: "narvik" });

    expect(narvik.id).not.toBe(harstad.id);
    expect(narvik.inviteCode).not.toBe(harstad.inviteCode);
    expect(groupData(narvik.id).seasons).toHaveLength(1);
    expect(storedGroups()).toEqual([
      { ...harstad, keyPrefix: `g:${harstad.id}:` },
      { ...narvik, keyPrefix: `g:${narvik.id}:` },
    ]);
  });

  it.each([
    [{ name: "Harstad", slug: "Harstad" }, 400, "Slugs use lowercase letters, digits and dashes, 2 to 40 characters"],
    [{ name: "Harstad", slug: "scran ton" }, 400, "Slugs use lowercase letters, digits and dashes, 2 to 40 characters"],
    [{ name: "Harstad", slug: "-harstad" }, 400, "Slugs use lowercase letters, digits and dashes, 2 to 40 characters"],
    [{ name: "Harstad", slug: "s" }, 400, "Slugs use lowercase letters, digits and dashes, 2 to 40 characters"],
    [{ name: "Harstad" }, 400, "Slugs use lowercase letters, digits and dashes, 2 to 40 characters"],
    [{ name: "  ", slug: "harstad" }, 400, "Enter the group's name"],
    [{ name: "n".repeat(61), slug: "harstad" }, 400, "Group names can be at most 60 characters"],
    [{ name: "Office", slug: "office" }, 409, "Another group has that slug"],
  ])("rejects %j", async (body, status, error) => {
    const res = await (await siteAdmin()).post("/backend/groups", body);
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ error });
    expect(storedGroups()).toBeUndefined();
  });

  it("refuses a slug another group has", async () => {
    const lars = await siteAdmin();
    await createGroup(lars);
    const res = await lars.post("/backend/groups", { name: "Harstad again", slug: "harstad" });

    expect(res.status).toBe(409);
    expect(storedGroups()).toHaveLength(1);
  });

  it("refuses a body that isn't JSON, and a page on another site", async () => {
    const lars = await siteAdmin();
    expect((await lars.send("POST", "/backend/groups", "not json")).status).toBe(400);
    const cookie = lars.cookie!;
    const evil = await request("POST", "http://localhost/backend/groups", {
      body: { name: "Harstad", slug: "harstad" },
      headers: { Origin: "https://evil.test", Cookie: cookie },
    });
    expect(evil.status).toBe(403);
    expect(storedGroups()).toBeUndefined();
  });
});

describe("the registry", () => {
  it("refuses to load a group whose key prefix could reach another group's data", async () => {
    const lars = await siteAdmin();
    const base = { slug: "harstad", name: "Harstad", inviteCode: "abcdefghjk", createdAt: "2026-12-10T12:00:00.000Z" };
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
  it("shows each group's slug, name and role, never an invite code or a hash", async () => {
    const lars = await siteAdmin();
    const group = await createGroup(lars);
    const res = await lars.session();

    expect(res.body).toEqual({
      user: {
        id: expect.any(String),
        name: LARS.name,
        email: LARS.email,
        siteAdmin: true,
        memberships: [{ groupId: group.id, slug: "harstad", name: "Harstad", role: "admin" }],
      },
    });
    expect(JSON.stringify(res.body)).not.toContain(group.inviteCode);
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|scrypt|inviteCode|keyPrefix|tokenVersion/);
  });

  it("loads an account saved before groups as having none", async () => {
    const nora = browser();
    const { body } = await nora.signUp();
    dropMemberships(body.user!.id);

    expect(await memberships(nora)).toEqual([]);
    expect((await nora.signIn()).body.user?.memberships).toEqual([]);
  });
});
