import { describe, expect, it, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { browser } from "./harness/accounts";
import { createGroup, invite, join, rotateInvite, setRole, signedUp, siteAdmin, userId } from "./harness/groups";
import { storedGroups } from "./harness/seed";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// A group's invite code (#264): its admins and site admins can read it and
// rotate it to a new one, after which the old code joins nothing.

const PAM = { email: "pam@dunder.test", name: "Pam" };
const JIM = { email: "jim@dunder.test", name: "Jim" };

describe("while the accounts toggle is off (production)", () => {
  it.each(["GET", "POST"] as const)("%s /backend/groups/[slug]/invite doesn't exist", async (method) => {
    const michael = await siteAdmin();
    const scranton = await createGroup(michael);
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await michael.send(method, `/backend/groups/${scranton.slug}/invite`);

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(storedGroups()).toEqual([expect.objectContaining({ inviteCode: scranton.inviteCode })]);
  });
});

describe("who may see and change the invite code", () => {
  it("needs a session", async () => {
    await createGroup(await siteAdmin());
    expect((await invite(browser(), "scranton")).status).toBe(401);
    expect((await rotateInvite(browser(), "scranton")).status).toBe(401);
  });

  it("refuses a rotation from another site", async () => {
    const michael = await siteAdmin();
    const scranton = await createGroup(michael);
    const res = await michael.send("POST", "/backend/groups/scranton/invite", undefined, { Origin: "https://evil.test" });

    expect(res.status).toBe(403);
    expect((await invite(michael, "scranton")).body.inviteCode).toBe(scranton.inviteCode);
  });

  it("answers 404 for a group that doesn't exist", async () => {
    const michael = await siteAdmin();
    expect((await invite(michael, "nowhere")).status).toBe(404);
    expect((await rotateInvite(michael, "nowhere")).status).toBe(404);
  });

  it("is for the group's admins and site admins, not members or other groups' admins", async () => {
    const michael = await siteAdmin();
    const scranton = await createGroup(michael);
    const stamford = await createGroup(michael, { name: "Stamford", slug: "stamford" });
    const pam = await signedUp({ ...PAM, inviteCode: scranton.inviteCode });
    const jim = await signedUp({ ...JIM, inviteCode: stamford.inviteCode }, "203.0.113.31");
    await setRole(michael, "stamford", await userId(jim), "admin");

    for (const who of [pam, jim]) {
      const read = await invite(who, "scranton");
      expect(read.status).toBe(403);
      expect(JSON.stringify(read.body)).not.toContain(scranton.inviteCode);
      expect((await rotateInvite(who, "scranton")).status).toBe(403);
    }
    expect((await invite(jim, "stamford")).body).toEqual({ inviteCode: stamford.inviteCode, sharedCode: false });

    // A site admin who isn't a member of the group.
    const ryan = await signedUp({ email: "ryan@dunder.test", name: "Ryan" }, "203.0.113.32");
    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${await userId(ryan)}`);
    expect((await invite(ryan, "scranton")).body).toEqual({ inviteCode: scranton.inviteCode, sharedCode: false });
  });
});

describe("reading and rotating the code", () => {
  it("returns the group's current code", async () => {
    const michael = await siteAdmin();
    const scranton = await createGroup(michael);
    const res = await invite(michael, "scranton");

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({ inviteCode: scranton.inviteCode, sharedCode: false });
  });

  it("rotates to a new code that joins, and the old one stops working at join and sign-up", async () => {
    const michael = await siteAdmin();
    const scranton = await createGroup(michael);

    const res = await rotateInvite(michael, "scranton");

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const code = res.body.inviteCode!;
    expect(code).toMatch(/^[a-z2-9]{10}$/);
    expect(code).not.toBe(scranton.inviteCode);
    expect(res.body).toEqual({ inviteCode: code, sharedCode: false });
    expect((await invite(michael, "scranton")).body.inviteCode).toBe(code);

    const pam = await signedUp(PAM);
    expect((await join(pam, scranton.inviteCode)).status).toBe(400);
    expect((await browser({ ip: "203.0.113.40" }).signUp({ ...JIM, inviteCode: scranton.inviteCode })).status).toBe(400);
    expect((await join(pam, code)).body).toMatchObject({ group: { slug: "scranton", role: "member" } });
    const dwight = await browser({ ip: "203.0.113.41" }).signUp({ email: "dwight@dunder.test", name: "Dwight", inviteCode: code });
    expect(dwight.body.user?.memberships).toEqual([expect.objectContaining({ slug: "scranton" })]);
  });

  it("keeps the group's other fields as they were", async () => {
    const michael = await siteAdmin();
    const scranton = await createGroup(michael);
    await rotateInvite(michael, "scranton");

    expect(storedGroups()).toEqual([{ ...scranton, keyPrefix: `g:${scranton.id}:`, inviteCode: expect.any(String) }]);
  });
});

describe("today's league (the legacy group)", () => {
  it("shows the shared code as its invite code until it has its own, without storing anything", async () => {
    const michael = await siteAdmin();
    const res = await invite(michael, "office");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ inviteCode: SHARED_SECRET, sharedCode: true });
    expect(storedGroups()).toBeUndefined();
  });

  it("gets its own code on rotation, after which the shared code no longer joins it", async () => {
    const michael = await siteAdmin();
    const res = await rotateInvite(michael, "office");

    expect(res.status).toBe(200);
    const code = res.body.inviteCode!;
    expect(code).toMatch(/^[a-z2-9]{10}$/);
    expect(res.body).toEqual({ inviteCode: code, sharedCode: false });
    expect(storedGroups()).toEqual([
      { id: "legacy", keyPrefix: "", slug: "office", name: "Office", inviteCode: code, createdAt: null },
    ]);
    expect((await invite(michael, "office")).body).toEqual({ inviteCode: code, sharedCode: false });

    const pam = await signedUp(PAM);
    expect((await join(pam, SHARED_SECRET)).status).toBe(400);
    expect((await browser({ ip: "203.0.113.40" }).signUp({ ...JIM, inviteCode: SHARED_SECRET })).status).toBe(400);
    expect((await join(pam, code)).body).toMatchObject({ group: { groupId: "legacy", slug: "office" } });
  });

  it("keeps stored groups when it is saved for the first time", async () => {
    const michael = await siteAdmin();
    const scranton = await createGroup(michael);
    await rotateInvite(michael, "office");

    expect(storedGroups()).toEqual([
      expect.objectContaining({ id: "legacy", slug: "office" }),
      expect.objectContaining({ id: scranton.id, inviteCode: scranton.inviteCode }),
    ]);
    expect((await invite(michael, "scranton")).body.inviteCode).toBe(scranton.inviteCode);
  });

  it("has no code to show without a shared code", async () => {
    vi.stubEnv("PONGHUB_SHARED_SECRET", "");
    vi.stubEnv("PONGHUB_AUTH_SECRET", "integration-signing-key");
    const michael = await siteAdmin();
    expect((await invite(michael, "office")).body).toEqual({ inviteCode: null, sharedCode: false });
  });
});
