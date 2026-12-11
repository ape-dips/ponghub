import { describe, expect, it, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { NORA, browser } from "./harness/accounts";
import { createGroup, join, memberships, siteAdmin } from "./harness/groups";
import { seedGroups, storedGroups } from "./harness/seed";

// Joining groups with invite codes (#262): later, or at sign-up. Wrong codes
// count against the IP and the user, and sign-ups against the IP.

const signedIn = async (account: Partial<typeof NORA> = {}, ip = "203.0.113.20") => {
  const who = browser({ ip });
  const res = await who.signUp(account);
  if (res.status !== 201) throw new Error(`sign-up: ${res.status} ${JSON.stringify(res.body)}`);
  return who;
};

describe("joining a group", () => {
  it("needs a session", async () => {
    expect((await join(browser(), SHARED_SECRET)).status).toBe(401);
  });

  it("adds the user as a member of the group with that code", async () => {
    const harstad = await createGroup(await siteAdmin());
    const nora = await signedIn();

    const res = await join(nora, ` ${harstad.inviteCode} `);

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({ group: { groupId: harstad.id, slug: "harstad", name: "Harstad", role: "member" } });
    expect(await memberships(nora)).toEqual([{ groupId: harstad.id, slug: "harstad", name: "Harstad", role: "member" }]);
  });

  it("does nothing more when the user is already in the group, and keeps an admin an admin", async () => {
    const lars = await siteAdmin();
    const harstad = await createGroup(lars);
    const nora = await signedIn();
    await join(nora, harstad.inviteCode);

    expect((await join(nora, harstad.inviteCode)).status).toBe(200);
    expect(await memberships(nora)).toHaveLength(1);
    expect((await join(lars, harstad.inviteCode)).body).toMatchObject({ group: { role: "admin" } });
    expect(await memberships(lars)).toEqual([expect.objectContaining({ role: "admin" })]);
  });

  it("joins today's league with the shared code, without storing the registry", async () => {
    const nora = await signedIn();
    const res = await join(nora, SHARED_SECRET);

    expect(res.body).toEqual({ group: { groupId: "legacy", slug: "office", name: "Office", role: "member" } });
    expect(storedGroups()).toBeUndefined();
  });

  it("can't join today's league by code without a shared code", async () => {
    vi.stubEnv("PONGHUB_SHARED_SECRET", "");
    vi.stubEnv("PONGHUB_AUTH_SECRET", "integration-signing-key");
    const nora = await signedIn();
    expect((await join(nora, "")).status).toBe(400);
    expect((await join(nora, "undefined")).status).toBe(400);
  });

  it("uses today's league's own code once it has one, instead of the shared code", async () => {
    seedGroups([{ id: "legacy", slug: "office", name: "Office", keyPrefix: "", inviteCode: "new-office-code", createdAt: null }]);
    const nora = await signedIn();

    expect((await join(nora, SHARED_SECRET)).status).toBe(400);
    expect((await join(nora, "new-office-code")).body).toMatchObject({ group: { groupId: "legacy", slug: "office" } });
  });

  it("refuses a wrong or missing code without naming any group", async () => {
    await createGroup(await siteAdmin());
    const nora = await signedIn();

    for (const code of ["nope", "", 42, undefined]) {
      const res = await join(nora, code);
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).not.toMatch(/Harstad|harstad|Office/);
    }
    expect((await join(nora, "nope")).body).toEqual({ error: "Wrong invite code" });
    expect(await memberships(nora)).toEqual([]);
  });
});

describe("signing up with an invite code", () => {
  it("joins that group as a member", async () => {
    const harstad = await createGroup(await siteAdmin());
    const nora = browser();
    const res = await nora.signUp({ inviteCode: harstad.inviteCode });

    expect(res.status).toBe(201);
    expect(res.body.user?.memberships).toEqual([{ groupId: harstad.id, slug: "harstad", name: "Harstad", role: "member" }]);
    expect(await memberships(nora)).toEqual(res.body.user?.memberships);
  });

  it("ignores an empty code", async () => {
    const res = await browser().signUp({ inviteCode: "  " });
    expect(res.status).toBe(201);
    expect(res.body.user?.memberships).toEqual([]);
  });

  it("refuses a wrong code and creates no account", async () => {
    const nora = browser();
    const res = await nora.signUp({ inviteCode: "nope" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Wrong invite code" });
    expect(nora.cookie).toBeNull();
    expect((await browser().signIn()).status).toBe(401);
    expect((await browser().signUp()).status).toBe(201);
  });
});

describe("limits", () => {
  it("blocks a user after 10 wrong codes from anywhere, even the right one", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    const harstad = await createGroup(await siteAdmin());
    const nora = await signedIn();
    for (let i = 0; i < 10; i++) {
      const elsewhere = browser({ ip: `198.51.100.${i}` });
      await elsewhere.signIn();
      expect((await join(elsewhere, `wrong-${i}`)).status).toBe(400);
    }

    const blocked = await join(nora, harstad.inviteCode);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: "Too many wrong invite codes. Try again in 15 minutes." });
    expect(blocked.headers.get("Retry-After")).toBe("900");
    expect(await memberships(nora)).toEqual([]);

    vi.setSystemTime(new Date("2026-12-10T12:15:00Z"));
    expect((await join(nora, harstad.inviteCode)).status).toBe(200);
  });

  it("blocks an IP after 10 wrong codes, whoever tries them, counting sign-ups", async () => {
    const harstad = await createGroup(await siteAdmin());
    for (let i = 0; i < 5; i++) {
      expect((await join(await signedIn({ email: `guess${i}@nordlys.test` }, "203.0.113.66"), "nope")).status).toBe(400);
      expect((await browser({ ip: "203.0.113.66" }).signUp({ email: `x${i}@nordlys.test`, inviteCode: "nope" })).status).toBe(400);
    }

    const nora = await signedIn({}, "203.0.113.67");
    const sameIp = browser({ ip: "203.0.113.66" });
    expect((await sameIp.signIn("guess0@nordlys.test")).status).toBe(200);
    expect((await join(sameIp, harstad.inviteCode)).status).toBe(429);
    expect((await sameIp.signUp({ email: "henrik@nordlys.test", inviteCode: harstad.inviteCode })).status).toBe(429);
    expect((await join(nora, harstad.inviteCode)).status).toBe(200);
  });

  it("allows 10 sign-ups an hour from one IP", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    for (let i = 0; i < 10; i++) {
      expect((await browser({ ip: "203.0.113.70" }).signUp({ email: `p${i}@nordlys.test` })).status).toBe(201);
    }

    const blocked = await browser({ ip: "203.0.113.70" }).signUp({ email: "late@nordlys.test" });
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: "Too many sign-ups from this network. Try again in 60 minutes." });
    expect(blocked.headers.get("Retry-After")).toBe("3600");
    expect((await browser({ ip: "203.0.113.71" }).signUp({ email: "late@nordlys.test" })).status).toBe(201);

    vi.setSystemTime(new Date("2026-12-10T13:00:00Z"));
    expect((await browser({ ip: "203.0.113.70" }).signUp({ email: "later@nordlys.test" })).status).toBe(201);
  });
});
