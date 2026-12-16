import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { browser } from "./harness/accounts";
import { LARS as GITHUB_LARS, configureGitHub, fakeGitHub, signInWithGitHub } from "./harness/github";
import {
  LARS,
  createLeague,
  join,
  members,
  memberships,
  removeMember,
  setRole,
  signedUp,
  siteAdmin,
  userId,
} from "./harness/leagues";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// A league's members and their roles (#264), by league id (#323): league admins
// and site admins list them, change roles and remove members. A league always
// keeps an admin.

const NORA = { email: "nora@nordlys.test", name: "Nora" };
const HENRIK = { email: "henrik@nordlys.test", name: "Henrik" };

/** Lars (site admin) creates Harstad; Nora joins it as a member. */
async function harstadWithPam() {
  const lars = await siteAdmin();
  const harstad = await createLeague(lars);
  const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
  return { lars, harstad, nora, larsId: await userId(lars), noraId: await userId(nora) };
}

describe("members who signed in with GitHub (#268)", () => {
  let github: ReturnType<typeof fakeGitHub>;
  beforeEach(() => {
    configureGitHub();
    github = fakeGitHub();
  });
  afterEach(() => github.restore());

  it("lists a GitHub account, which has no email, with email: null", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const gh = browser();
    await signInWithGitHub(gh);
    expect((await join(gh, harstad.inviteCode)).status).toBe(200);

    const list = await members(lars, harstad.id);

    expect(list.status).toBe(200);
    expect(list.body.members).toContainEqual({
      userId: await userId(gh),
      name: GITHUB_LARS.name,
      email: null,
      role: "member",
      player: { id: expect.any(Number), name: GITHUB_LARS.name, createdForAccount: true, nameBeforeLink: null },
    });
  });
});

describe("while the accounts toggle is off (production)", () => {
  it.each([
    ["GET", "/backend/leagues/LEAGUE/members"],
    ["PUT", "/backend/leagues/LEAGUE/members/ID"],
    ["DELETE", "/backend/leagues/LEAGUE/members/ID"],
  ] as const)("%s %s doesn't exist", async (method, path) => {
    const { lars, harstad, nora, noraId } = await harstadWithPam();
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await lars.send(method, path.replace("LEAGUE", harstad.id).replace("ID", noraId), { role: "admin" });

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "true");
    resetFeatureToggleCache();
    expect(await memberships(nora)).toEqual([expect.objectContaining({ leagueId: harstad.id, role: "member" })]);
  });
});

describe("who may manage members", () => {
  it("needs a session", async () => {
    const { harstad, noraId } = await harstadWithPam();
    expect((await members(browser(), harstad.id)).status).toBe(401);
    expect((await setRole(browser(), harstad.id, noraId, "admin")).status).toBe(401);
    expect((await removeMember(browser(), harstad.id, noraId)).status).toBe(401);
  });

  it("refuses changes from another site", async () => {
    const { lars, harstad, nora, noraId } = await harstadWithPam();
    const evil = { Origin: "https://evil.test" };

    expect((await lars.send("PUT", `/backend/leagues/${harstad.id}/members/${noraId}`, { role: "admin" }, evil)).status).toBe(403);
    expect((await lars.send("DELETE", `/backend/leagues/${harstad.id}/members/${noraId}`, undefined, evil)).status).toBe(403);
    expect(await memberships(nora)).toEqual([expect.objectContaining({ role: "member" })]);
  });

  it("answers 404 for a league that doesn't exist, or someone who isn't in it", async () => {
    const { lars, harstad, noraId } = await harstadWithPam();
    const henrik = await signedUp(HENRIK, "203.0.113.31");

    // The name isn't an address: only the id is (#323).
    expect((await members(lars, "harstad")).status).toBe(404);
    expect((await members(lars, "nowhere")).status).toBe(404);
    expect((await setRole(lars, "nowhere", noraId, "admin")).status).toBe(404);
    expect((await removeMember(lars, "nowhere", noraId)).status).toBe(404);
    expect((await setRole(lars, harstad.id, await userId(henrik), "admin")).status).toBe(404);
    expect((await removeMember(lars, harstad.id, "no-such-user")).status).toBe(404);
  });

  it("is for the league's admins and site admins, not members or other leagues' admins", async () => {
    const { lars, harstad, nora, larsId, noraId } = await harstadWithPam();
    const narvik = await createLeague(lars, { name: "Narvik" });
    const henrik = await signedUp({ ...HENRIK, inviteCode: narvik.inviteCode }, "203.0.113.31");
    await setRole(lars, narvik.id, await userId(henrik), "admin");

    for (const who of [nora, henrik]) {
      const list = await members(who, harstad.id);
      expect(list.status).toBe(403);
      expect(JSON.stringify(list.body)).not.toContain(LARS.email);
      expect((await setRole(who, harstad.id, noraId, "admin")).status).toBe(403);
      expect((await removeMember(who, harstad.id, larsId)).status).toBe(403);
    }
    expect(await memberships(lars)).toHaveLength(2);

    const eirik = await signedUp({ email: "eirik@nordlys.test", name: "Eirik" }, "203.0.113.32");
    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${await userId(eirik)}`);
    expect((await members(eirik, harstad.id)).status).toBe(200);
    expect((await setRole(eirik, harstad.id, noraId, "admin")).status).toBe(200);
  });
});

describe("listing members", () => {
  it("lists everyone in the league with their email and role, and nobody else", async () => {
    const { lars, harstad, larsId, noraId } = await harstadWithPam();
    const henrik = await signedUp(HENRIK, "203.0.113.31");
    await join(henrik, harstad.inviteCode);
    await signedUp({ email: "ola@nordlys.test", name: "Ola" }, "203.0.113.33");
    const narvik = await createLeague(lars, { name: "Narvik" });

    const res = await members(lars, harstad.id);

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({
      members: [
        // The league's creator has no player there; joining gives one (#332).
        { userId: larsId, name: LARS.name, email: LARS.email, role: "admin", player: null },
        { userId: noraId, name: NORA.name, email: NORA.email, role: "member", player: { id: expect.any(Number), name: NORA.name, createdForAccount: true, nameBeforeLink: null } },
        { userId: await userId(henrik), name: HENRIK.name, email: HENRIK.email, role: "member", player: { id: expect.any(Number), name: HENRIK.name, createdForAccount: true, nameBeforeLink: null } },
      ],
    });
    expect((await members(lars, narvik.id)).body.members).toEqual([expect.objectContaining({ userId: larsId })]);
  });

  it("lists today's league's members, who joined with the shared code", async () => {
    const lars = await siteAdmin();
    const nora = await signedUp({ ...NORA, inviteCode: SHARED_SECRET });

    expect((await members(lars, "legacy")).body).toEqual({
      members: [{ userId: await userId(nora), name: NORA.name, email: NORA.email, role: "member", player: { id: expect.any(Number), name: NORA.name, createdForAccount: true, nameBeforeLink: null } }],
    });
  });
});

describe("changing roles", () => {
  it("makes a member an admin, who can then manage the league", async () => {
    const { lars, harstad, nora, noraId } = await harstadWithPam();
    const res = await setRole(lars, harstad.id, noraId, "admin");

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({
      member: { userId: noraId, name: NORA.name, email: NORA.email, role: "admin", player: { id: expect.any(Number), name: NORA.name, createdForAccount: true, nameBeforeLink: null } },
    });
    expect(await memberships(nora)).toEqual([expect.objectContaining({ leagueId: harstad.id, role: "admin" })]);
    expect((await members(nora, harstad.id)).status).toBe(200);
  });

  it("makes an admin a member again while another admin is left", async () => {
    const { lars, harstad, nora, larsId, noraId } = await harstadWithPam();
    await setRole(lars, harstad.id, noraId, "admin");

    expect((await setRole(nora, harstad.id, larsId, "member")).body).toMatchObject({ member: { role: "member" } });
    expect(await memberships(lars)).toEqual([expect.objectContaining({ leagueId: harstad.id, role: "member" })]);
  });

  it("refuses a role that doesn't exist", async () => {
    const { lars, harstad, nora, noraId } = await harstadWithPam();
    for (const role of ["owner", "", 1, undefined]) {
      const res = await setRole(lars, harstad.id, noraId, role);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "The role is admin or member" });
    }
    expect((await lars.send("PUT", `/backend/leagues/${harstad.id}/members/${noraId}`, "not json")).status).toBe(400);
    expect(await memberships(nora)).toEqual([expect.objectContaining({ role: "member" })]);
  });

  it("won't demote the last admin", async () => {
    const { lars, harstad, larsId } = await harstadWithPam();
    const res = await setRole(lars, harstad.id, larsId, "member");

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "A league needs at least one admin. Make someone else an admin first." });
    expect(await memberships(lars)).toEqual([expect.objectContaining({ role: "admin" })]);
  });
});

describe("removing members", () => {
  it("takes the member out of the league and its list", async () => {
    const { lars, harstad, nora, larsId, noraId } = await harstadWithPam();
    const res = await removeMember(lars, harstad.id, noraId);

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({ removed: noraId });
    expect(await memberships(nora)).toEqual([]);
    expect((await members(lars, harstad.id)).body.members).toEqual([expect.objectContaining({ userId: larsId })]);
    expect((await join(nora, harstad.inviteCode)).body).toMatchObject({ league: { role: "member" } });
  });

  it("lets members remove themselves", async () => {
    const { lars, harstad, nora, noraId } = await harstadWithPam();
    const res = await removeMember(nora, harstad.id, noraId);

    expect(res.status).toBe(200);
    expect(await memberships(nora)).toEqual([]);
    expect((await members(lars, harstad.id)).body.members).toHaveLength(1);
  });

  it("won't remove the last admin, even when they ask to leave", async () => {
    const { lars, harstad, larsId } = await harstadWithPam();
    const res = await removeMember(lars, harstad.id, larsId);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "A league needs at least one admin. Make someone else an admin first." });
    expect(await memberships(lars)).toEqual([expect.objectContaining({ role: "admin" })]);
  });

  it("lets an admin leave once another admin is left", async () => {
    const { lars, harstad, nora, larsId, noraId } = await harstadWithPam();
    await setRole(lars, harstad.id, noraId, "admin");

    expect((await removeMember(lars, harstad.id, larsId)).status).toBe(200);
    expect((await members(nora, harstad.id)).body.members).toEqual([expect.objectContaining({ userId: noraId, role: "admin" })]);
  });
});
