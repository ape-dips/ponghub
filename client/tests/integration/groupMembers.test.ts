import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { browser } from "./harness/accounts";
import { LARS as GITHUB_LARS, configureGitHub, fakeGitHub, signInWithGitHub } from "./harness/github";
import {
  LARS,
  createGroup,
  join,
  members,
  memberships,
  removeMember,
  setRole,
  signedUp,
  siteAdmin,
  userId,
} from "./harness/groups";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// A group's members and their roles (#264): group admins and site admins list
// them, change roles and remove members. A group always keeps an admin.

const NORA = { email: "nora@nordlys.test", name: "Nora" };
const HENRIK = { email: "henrik@nordlys.test", name: "Henrik" };

/** Lars (site admin) creates Harstad; Nora joins it as a member. */
async function harstadWithPam() {
  const lars = await siteAdmin();
  const harstad = await createGroup(lars);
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
    const harstad = await createGroup(lars);
    const gh = browser();
    await signInWithGitHub(gh);
    expect((await join(gh, harstad.inviteCode)).status).toBe(200);

    const list = await members(lars, "harstad");

    expect(list.status).toBe(200);
    expect(list.body.members).toContainEqual({
      userId: await userId(gh),
      name: GITHUB_LARS.name,
      email: null,
      role: "member",
    });
  });
});

describe("while the accounts toggle is off (production)", () => {
  it.each([
    ["GET", "/backend/groups/harstad/members"],
    ["PUT", "/backend/groups/harstad/members/ID"],
    ["DELETE", "/backend/groups/harstad/members/ID"],
  ] as const)("%s %s doesn't exist", async (method, path) => {
    const { lars, nora, noraId } = await harstadWithPam();
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await lars.send(method, path.replace("ID", noraId), { role: "admin" });

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "true");
    resetFeatureToggleCache();
    expect(await memberships(nora)).toEqual([expect.objectContaining({ slug: "harstad", role: "member" })]);
  });
});

describe("who may manage members", () => {
  it("needs a session", async () => {
    const { noraId } = await harstadWithPam();
    expect((await members(browser(), "harstad")).status).toBe(401);
    expect((await setRole(browser(), "harstad", noraId, "admin")).status).toBe(401);
    expect((await removeMember(browser(), "harstad", noraId)).status).toBe(401);
  });

  it("refuses changes from another site", async () => {
    const { lars, nora, noraId } = await harstadWithPam();
    const evil = { Origin: "https://evil.test" };

    expect((await lars.send("PUT", `/backend/groups/harstad/members/${noraId}`, { role: "admin" }, evil)).status).toBe(403);
    expect((await lars.send("DELETE", `/backend/groups/harstad/members/${noraId}`, undefined, evil)).status).toBe(403);
    expect(await memberships(nora)).toEqual([expect.objectContaining({ role: "member" })]);
  });

  it("answers 404 for a group that doesn't exist, or someone who isn't in it", async () => {
    const { lars, noraId } = await harstadWithPam();
    const henrik = await signedUp(HENRIK, "203.0.113.31");

    expect((await members(lars, "nowhere")).status).toBe(404);
    expect((await setRole(lars, "nowhere", noraId, "admin")).status).toBe(404);
    expect((await removeMember(lars, "nowhere", noraId)).status).toBe(404);
    expect((await setRole(lars, "harstad", await userId(henrik), "admin")).status).toBe(404);
    expect((await removeMember(lars, "harstad", "no-such-user")).status).toBe(404);
  });

  it("is for the group's admins and site admins, not members or other groups' admins", async () => {
    const { lars, harstad, nora, larsId, noraId } = await harstadWithPam();
    const narvik = await createGroup(lars, { name: "Narvik", slug: "narvik" });
    const henrik = await signedUp({ ...HENRIK, inviteCode: narvik.inviteCode }, "203.0.113.31");
    await setRole(lars, "narvik", await userId(henrik), "admin");

    for (const who of [nora, henrik]) {
      const list = await members(who, "harstad");
      expect(list.status).toBe(403);
      expect(JSON.stringify(list.body)).not.toContain(LARS.email);
      expect((await setRole(who, "harstad", noraId, "admin")).status).toBe(403);
      expect((await removeMember(who, "harstad", larsId)).status).toBe(403);
    }
    expect(await memberships(lars)).toHaveLength(2);

    const eirik = await signedUp({ email: "eirik@nordlys.test", name: "Eirik" }, "203.0.113.32");
    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${await userId(eirik)}`);
    expect((await members(eirik, harstad.slug)).status).toBe(200);
    expect((await setRole(eirik, harstad.slug, noraId, "admin")).status).toBe(200);
  });
});

describe("listing members", () => {
  it("lists everyone in the group with their email and role, and nobody else", async () => {
    const { lars, harstad, larsId, noraId } = await harstadWithPam();
    const henrik = await signedUp(HENRIK, "203.0.113.31");
    await join(henrik, harstad.inviteCode);
    await signedUp({ email: "ola@nordlys.test", name: "Ola" }, "203.0.113.33");
    await createGroup(lars, { name: "Narvik", slug: "narvik" });

    const res = await members(lars, "harstad");

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({
      members: [
        { userId: larsId, name: LARS.name, email: LARS.email, role: "admin" },
        { userId: noraId, name: NORA.name, email: NORA.email, role: "member" },
        { userId: await userId(henrik), name: HENRIK.name, email: HENRIK.email, role: "member" },
      ],
    });
    expect((await members(lars, "narvik")).body.members).toEqual([expect.objectContaining({ userId: larsId })]);
  });

  it("lists today's league's members, who joined with the shared code", async () => {
    const lars = await siteAdmin();
    const nora = await signedUp({ ...NORA, inviteCode: SHARED_SECRET });

    expect((await members(lars, "office")).body).toEqual({
      members: [{ userId: await userId(nora), name: NORA.name, email: NORA.email, role: "member" }],
    });
  });
});

describe("changing roles", () => {
  it("makes a member an admin, who can then manage the group", async () => {
    const { lars, nora, noraId } = await harstadWithPam();
    const res = await setRole(lars, "harstad", noraId, "admin");

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({ member: { userId: noraId, name: NORA.name, email: NORA.email, role: "admin" } });
    expect(await memberships(nora)).toEqual([expect.objectContaining({ slug: "harstad", role: "admin" })]);
    expect((await members(nora, "harstad")).status).toBe(200);
  });

  it("makes an admin a member again while another admin is left", async () => {
    const { lars, nora, larsId, noraId } = await harstadWithPam();
    await setRole(lars, "harstad", noraId, "admin");

    expect((await setRole(nora, "harstad", larsId, "member")).body).toMatchObject({ member: { role: "member" } });
    expect(await memberships(lars)).toEqual([expect.objectContaining({ slug: "harstad", role: "member" })]);
  });

  it("refuses a role that doesn't exist", async () => {
    const { lars, nora, noraId } = await harstadWithPam();
    for (const role of ["owner", "", 1, undefined]) {
      const res = await setRole(lars, "harstad", noraId, role);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "The role is admin or member" });
    }
    expect((await lars.send("PUT", `/backend/groups/harstad/members/${noraId}`, "not json")).status).toBe(400);
    expect(await memberships(nora)).toEqual([expect.objectContaining({ role: "member" })]);
  });

  it("won't demote the last admin", async () => {
    const { lars, larsId } = await harstadWithPam();
    const res = await setRole(lars, "harstad", larsId, "member");

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "A group needs at least one admin. Make someone else an admin first." });
    expect(await memberships(lars)).toEqual([expect.objectContaining({ role: "admin" })]);
  });
});

describe("removing members", () => {
  it("takes the member out of the group and its list", async () => {
    const { lars, harstad, nora, larsId, noraId } = await harstadWithPam();
    const res = await removeMember(lars, "harstad", noraId);

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({ removed: noraId });
    expect(await memberships(nora)).toEqual([]);
    expect((await members(lars, "harstad")).body.members).toEqual([expect.objectContaining({ userId: larsId })]);
    expect((await join(nora, harstad.inviteCode)).body).toMatchObject({ group: { role: "member" } });
  });

  it("lets members remove themselves", async () => {
    const { lars, nora, noraId } = await harstadWithPam();
    const res = await removeMember(nora, "harstad", noraId);

    expect(res.status).toBe(200);
    expect(await memberships(nora)).toEqual([]);
    expect((await members(lars, "harstad")).body.members).toHaveLength(1);
  });

  it("won't remove the last admin, even when they ask to leave", async () => {
    const { lars, larsId } = await harstadWithPam();
    const res = await removeMember(lars, "harstad", larsId);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "A group needs at least one admin. Make someone else an admin first." });
    expect(await memberships(lars)).toEqual([expect.objectContaining({ role: "admin" })]);
  });

  it("lets an admin leave once another admin is left", async () => {
    const { lars, nora, larsId, noraId } = await harstadWithPam();
    await setRole(lars, "harstad", noraId, "admin");

    expect((await removeMember(lars, "harstad", larsId)).status).toBe(200);
    expect((await members(nora, "harstad")).body.members).toEqual([expect.objectContaining({ userId: noraId, role: "admin" })]);
  });
});
