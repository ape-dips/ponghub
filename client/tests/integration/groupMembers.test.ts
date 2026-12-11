import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { browser } from "./harness/accounts";
import { MICHAEL as GITHUB_MICHAEL, configureGitHub, fakeGitHub, signInWithGitHub } from "./harness/github";
import {
  MICHAEL,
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

const PAM = { email: "pam@dunder.test", name: "Pam" };
const JIM = { email: "jim@dunder.test", name: "Jim" };

/** Michael (site admin) creates Scranton; Pam joins it as a member. */
async function scrantonWithPam() {
  const michael = await siteAdmin();
  const scranton = await createGroup(michael);
  const pam = await signedUp({ ...PAM, inviteCode: scranton.inviteCode });
  return { michael, scranton, pam, michaelId: await userId(michael), pamId: await userId(pam) };
}

describe("members who signed in with GitHub (#268)", () => {
  let github: ReturnType<typeof fakeGitHub>;
  beforeEach(() => {
    configureGitHub();
    github = fakeGitHub();
  });
  afterEach(() => github.restore());

  it("lists a GitHub account, which has no email, with email: null", async () => {
    const michael = await siteAdmin();
    const scranton = await createGroup(michael);
    const gh = browser();
    await signInWithGitHub(gh);
    expect((await join(gh, scranton.inviteCode)).status).toBe(200);

    const list = await members(michael, "scranton");

    expect(list.status).toBe(200);
    expect(list.body.members).toContainEqual({
      userId: await userId(gh),
      name: GITHUB_MICHAEL.name,
      email: null,
      role: "member",
    });
  });
});

describe("while the accounts toggle is off (production)", () => {
  it.each([
    ["GET", "/backend/groups/scranton/members"],
    ["PUT", "/backend/groups/scranton/members/ID"],
    ["DELETE", "/backend/groups/scranton/members/ID"],
  ] as const)("%s %s doesn't exist", async (method, path) => {
    const { michael, pam, pamId } = await scrantonWithPam();
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await michael.send(method, path.replace("ID", pamId), { role: "admin" });

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "true");
    resetFeatureToggleCache();
    expect(await memberships(pam)).toEqual([expect.objectContaining({ slug: "scranton", role: "member" })]);
  });
});

describe("who may manage members", () => {
  it("needs a session", async () => {
    const { pamId } = await scrantonWithPam();
    expect((await members(browser(), "scranton")).status).toBe(401);
    expect((await setRole(browser(), "scranton", pamId, "admin")).status).toBe(401);
    expect((await removeMember(browser(), "scranton", pamId)).status).toBe(401);
  });

  it("refuses changes from another site", async () => {
    const { michael, pam, pamId } = await scrantonWithPam();
    const evil = { Origin: "https://evil.test" };

    expect((await michael.send("PUT", `/backend/groups/scranton/members/${pamId}`, { role: "admin" }, evil)).status).toBe(403);
    expect((await michael.send("DELETE", `/backend/groups/scranton/members/${pamId}`, undefined, evil)).status).toBe(403);
    expect(await memberships(pam)).toEqual([expect.objectContaining({ role: "member" })]);
  });

  it("answers 404 for a group that doesn't exist, or someone who isn't in it", async () => {
    const { michael, pamId } = await scrantonWithPam();
    const jim = await signedUp(JIM, "203.0.113.31");

    expect((await members(michael, "nowhere")).status).toBe(404);
    expect((await setRole(michael, "nowhere", pamId, "admin")).status).toBe(404);
    expect((await removeMember(michael, "nowhere", pamId)).status).toBe(404);
    expect((await setRole(michael, "scranton", await userId(jim), "admin")).status).toBe(404);
    expect((await removeMember(michael, "scranton", "no-such-user")).status).toBe(404);
  });

  it("is for the group's admins and site admins, not members or other groups' admins", async () => {
    const { michael, scranton, pam, michaelId, pamId } = await scrantonWithPam();
    const stamford = await createGroup(michael, { name: "Stamford", slug: "stamford" });
    const jim = await signedUp({ ...JIM, inviteCode: stamford.inviteCode }, "203.0.113.31");
    await setRole(michael, "stamford", await userId(jim), "admin");

    for (const who of [pam, jim]) {
      const list = await members(who, "scranton");
      expect(list.status).toBe(403);
      expect(JSON.stringify(list.body)).not.toContain(MICHAEL.email);
      expect((await setRole(who, "scranton", pamId, "admin")).status).toBe(403);
      expect((await removeMember(who, "scranton", michaelId)).status).toBe(403);
    }
    expect(await memberships(michael)).toHaveLength(2);

    const ryan = await signedUp({ email: "ryan@dunder.test", name: "Ryan" }, "203.0.113.32");
    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${await userId(ryan)}`);
    expect((await members(ryan, scranton.slug)).status).toBe(200);
    expect((await setRole(ryan, scranton.slug, pamId, "admin")).status).toBe(200);
  });
});

describe("listing members", () => {
  it("lists everyone in the group with their email and role, and nobody else", async () => {
    const { michael, scranton, michaelId, pamId } = await scrantonWithPam();
    const jim = await signedUp(JIM, "203.0.113.31");
    await join(jim, scranton.inviteCode);
    await signedUp({ email: "toby@dunder.test", name: "Toby" }, "203.0.113.33");
    await createGroup(michael, { name: "Stamford", slug: "stamford" });

    const res = await members(michael, "scranton");

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({
      members: [
        { userId: michaelId, name: MICHAEL.name, email: MICHAEL.email, role: "admin" },
        { userId: pamId, name: PAM.name, email: PAM.email, role: "member" },
        { userId: await userId(jim), name: JIM.name, email: JIM.email, role: "member" },
      ],
    });
    expect((await members(michael, "stamford")).body.members).toEqual([expect.objectContaining({ userId: michaelId })]);
  });

  it("lists today's league's members, who joined with the shared code", async () => {
    const michael = await siteAdmin();
    const pam = await signedUp({ ...PAM, inviteCode: SHARED_SECRET });

    expect((await members(michael, "office")).body).toEqual({
      members: [{ userId: await userId(pam), name: PAM.name, email: PAM.email, role: "member" }],
    });
  });
});

describe("changing roles", () => {
  it("makes a member an admin, who can then manage the group", async () => {
    const { michael, pam, pamId } = await scrantonWithPam();
    const res = await setRole(michael, "scranton", pamId, "admin");

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({ member: { userId: pamId, name: PAM.name, email: PAM.email, role: "admin" } });
    expect(await memberships(pam)).toEqual([expect.objectContaining({ slug: "scranton", role: "admin" })]);
    expect((await members(pam, "scranton")).status).toBe(200);
  });

  it("makes an admin a member again while another admin is left", async () => {
    const { michael, pam, michaelId, pamId } = await scrantonWithPam();
    await setRole(michael, "scranton", pamId, "admin");

    expect((await setRole(pam, "scranton", michaelId, "member")).body).toMatchObject({ member: { role: "member" } });
    expect(await memberships(michael)).toEqual([expect.objectContaining({ slug: "scranton", role: "member" })]);
  });

  it("refuses a role that doesn't exist", async () => {
    const { michael, pam, pamId } = await scrantonWithPam();
    for (const role of ["owner", "", 1, undefined]) {
      const res = await setRole(michael, "scranton", pamId, role);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "The role is admin or member" });
    }
    expect((await michael.send("PUT", `/backend/groups/scranton/members/${pamId}`, "not json")).status).toBe(400);
    expect(await memberships(pam)).toEqual([expect.objectContaining({ role: "member" })]);
  });

  it("won't demote the last admin", async () => {
    const { michael, michaelId } = await scrantonWithPam();
    const res = await setRole(michael, "scranton", michaelId, "member");

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "A group needs at least one admin. Make someone else an admin first." });
    expect(await memberships(michael)).toEqual([expect.objectContaining({ role: "admin" })]);
  });
});

describe("removing members", () => {
  it("takes the member out of the group and its list", async () => {
    const { michael, scranton, pam, michaelId, pamId } = await scrantonWithPam();
    const res = await removeMember(michael, "scranton", pamId);

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({ removed: pamId });
    expect(await memberships(pam)).toEqual([]);
    expect((await members(michael, "scranton")).body.members).toEqual([expect.objectContaining({ userId: michaelId })]);
    expect((await join(pam, scranton.inviteCode)).body).toMatchObject({ group: { role: "member" } });
  });

  it("lets members remove themselves", async () => {
    const { michael, pam, pamId } = await scrantonWithPam();
    const res = await removeMember(pam, "scranton", pamId);

    expect(res.status).toBe(200);
    expect(await memberships(pam)).toEqual([]);
    expect((await members(michael, "scranton")).body.members).toHaveLength(1);
  });

  it("won't remove the last admin, even when they ask to leave", async () => {
    const { michael, michaelId } = await scrantonWithPam();
    const res = await removeMember(michael, "scranton", michaelId);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "A group needs at least one admin. Make someone else an admin first." });
    expect(await memberships(michael)).toEqual([expect.objectContaining({ role: "admin" })]);
  });

  it("lets an admin leave once another admin is left", async () => {
    const { michael, pam, michaelId, pamId } = await scrantonWithPam();
    await setRole(michael, "scranton", pamId, "admin");

    expect((await removeMember(michael, "scranton", michaelId)).status).toBe(200);
    expect((await members(pam, "scranton")).body.members).toEqual([expect.objectContaining({ userId: pamId, role: "admin" })]);
  });
});
