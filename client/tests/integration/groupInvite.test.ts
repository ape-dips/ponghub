import { describe, expect, it, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { browser } from "./harness/accounts";
import { createGroup, invite, join, rotateInvite, setRole, signedUp, siteAdmin, userId } from "./harness/groups";
import { storedGroups } from "./harness/seed";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// A group's invite code (#264): its admins and site admins can read it and
// rotate it to a new one, after which the old code joins nothing.

const NORA = { email: "nora@nordlys.test", name: "Nora" };
const HENRIK = { email: "henrik@nordlys.test", name: "Henrik" };

describe("while the accounts toggle is off (production)", () => {
  it.each(["GET", "POST"] as const)("%s /backend/groups/[slug]/invite doesn't exist", async (method) => {
    const lars = await siteAdmin();
    const harstad = await createGroup(lars);
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await lars.send(method, `/backend/groups/${harstad.slug}/invite`);

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(storedGroups()).toEqual([expect.objectContaining({ inviteCode: harstad.inviteCode })]);
  });
});

describe("who may see and change the invite code", () => {
  it("needs a session", async () => {
    await createGroup(await siteAdmin());
    expect((await invite(browser(), "harstad")).status).toBe(401);
    expect((await rotateInvite(browser(), "harstad")).status).toBe(401);
  });

  it("refuses a rotation from another site", async () => {
    const lars = await siteAdmin();
    const harstad = await createGroup(lars);
    const res = await lars.send("POST", "/backend/groups/harstad/invite", undefined, { Origin: "https://evil.test" });

    expect(res.status).toBe(403);
    expect((await invite(lars, "harstad")).body.inviteCode).toBe(harstad.inviteCode);
  });

  it("answers 404 for a group that doesn't exist", async () => {
    const lars = await siteAdmin();
    expect((await invite(lars, "nowhere")).status).toBe(404);
    expect((await rotateInvite(lars, "nowhere")).status).toBe(404);
  });

  it("is for the group's admins and site admins, not members or other groups' admins", async () => {
    const lars = await siteAdmin();
    const harstad = await createGroup(lars);
    const narvik = await createGroup(lars, { name: "Narvik", slug: "narvik" });
    const nora = await signedUp({ ...NORA, inviteCode: harstad.inviteCode });
    const henrik = await signedUp({ ...HENRIK, inviteCode: narvik.inviteCode }, "203.0.113.31");
    await setRole(lars, "narvik", await userId(henrik), "admin");

    for (const who of [nora, henrik]) {
      const read = await invite(who, "harstad");
      expect(read.status).toBe(403);
      expect(JSON.stringify(read.body)).not.toContain(harstad.inviteCode);
      expect((await rotateInvite(who, "harstad")).status).toBe(403);
    }
    expect((await invite(henrik, "narvik")).body).toEqual({ inviteCode: narvik.inviteCode, sharedCode: false });

    // A site admin who isn't a member of the group.
    const eirik = await signedUp({ email: "eirik@nordlys.test", name: "Eirik" }, "203.0.113.32");
    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${await userId(eirik)}`);
    expect((await invite(eirik, "harstad")).body).toEqual({ inviteCode: harstad.inviteCode, sharedCode: false });
  });
});

describe("reading and rotating the code", () => {
  it("returns the group's current code", async () => {
    const lars = await siteAdmin();
    const harstad = await createGroup(lars);
    const res = await invite(lars, "harstad");

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({ inviteCode: harstad.inviteCode, sharedCode: false });
  });

  it("rotates to a new code that joins, and the old one stops working at join and sign-up", async () => {
    const lars = await siteAdmin();
    const harstad = await createGroup(lars);

    const res = await rotateInvite(lars, "harstad");

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const code = res.body.inviteCode!;
    expect(code).toMatch(/^[a-z2-9]{10}$/);
    expect(code).not.toBe(harstad.inviteCode);
    expect(res.body).toEqual({ inviteCode: code, sharedCode: false });
    expect((await invite(lars, "harstad")).body.inviteCode).toBe(code);

    const nora = await signedUp(NORA);
    expect((await join(nora, harstad.inviteCode)).status).toBe(400);
    expect((await browser({ ip: "203.0.113.40" }).signUp({ ...HENRIK, inviteCode: harstad.inviteCode })).status).toBe(400);
    expect((await join(nora, code)).body).toMatchObject({ group: { slug: "harstad", role: "member" } });
    const sindre = await browser({ ip: "203.0.113.41" }).signUp({ email: "sindre@nordlys.test", name: "Sindre", inviteCode: code });
    expect(sindre.body.user?.memberships).toEqual([expect.objectContaining({ slug: "harstad" })]);
  });

  it("keeps the group's other fields as they were", async () => {
    const lars = await siteAdmin();
    const harstad = await createGroup(lars);
    await rotateInvite(lars, "harstad");

    expect(storedGroups()).toEqual([{ ...harstad, keyPrefix: `g:${harstad.id}:`, inviteCode: expect.any(String) }]);
  });
});

describe("today's league (the legacy group)", () => {
  it("shows the shared code as its invite code until it has its own, without storing anything", async () => {
    const lars = await siteAdmin();
    const res = await invite(lars, "office");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ inviteCode: SHARED_SECRET, sharedCode: true });
    expect(storedGroups()).toBeUndefined();
  });

  it("gets its own code on rotation, after which the shared code no longer joins it", async () => {
    const lars = await siteAdmin();
    const res = await rotateInvite(lars, "office");

    expect(res.status).toBe(200);
    const code = res.body.inviteCode!;
    expect(code).toMatch(/^[a-z2-9]{10}$/);
    expect(res.body).toEqual({ inviteCode: code, sharedCode: false });
    expect(storedGroups()).toEqual([
      { id: "legacy", keyPrefix: "", slug: "office", name: "Office", inviteCode: code, createdAt: null },
    ]);
    expect((await invite(lars, "office")).body).toEqual({ inviteCode: code, sharedCode: false });

    const nora = await signedUp(NORA);
    expect((await join(nora, SHARED_SECRET)).status).toBe(400);
    expect((await browser({ ip: "203.0.113.40" }).signUp({ ...HENRIK, inviteCode: SHARED_SECRET })).status).toBe(400);
    expect((await join(nora, code)).body).toMatchObject({ group: { groupId: "legacy", slug: "office" } });
  });

  it("keeps stored groups when it is saved for the first time", async () => {
    const lars = await siteAdmin();
    const harstad = await createGroup(lars);
    await rotateInvite(lars, "office");

    expect(storedGroups()).toEqual([
      expect.objectContaining({ id: "legacy", slug: "office" }),
      expect.objectContaining({ id: harstad.id, inviteCode: harstad.inviteCode }),
    ]);
    expect((await invite(lars, "harstad")).body.inviteCode).toBe(harstad.inviteCode);
  });

  it("has no code to show without a shared code", async () => {
    vi.stubEnv("PONGHUB_SHARED_SECRET", "");
    vi.stubEnv("PONGHUB_AUTH_SECRET", "integration-signing-key");
    const lars = await siteAdmin();
    expect((await invite(lars, "office")).body).toEqual({ inviteCode: null, sharedCode: false });
  });
});
