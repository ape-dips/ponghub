import { describe, expect, it, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { PAM, browser } from "./harness/accounts";
import { createGroup, join, memberships, siteAdmin } from "./harness/groups";
import { seedGroups, storedGroups } from "./harness/seed";

// Joining groups with invite codes (#262): later, or at sign-up. Wrong codes
// count against the IP and the user, and sign-ups against the IP.

const signedIn = async (account: Partial<typeof PAM> = {}, ip = "203.0.113.20") => {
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
    const scranton = await createGroup(await siteAdmin());
    const pam = await signedIn();

    const res = await join(pam, ` ${scranton.inviteCode} `);

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toEqual({ group: { groupId: scranton.id, slug: "scranton", name: "Scranton", role: "member" } });
    expect(await memberships(pam)).toEqual([{ groupId: scranton.id, slug: "scranton", name: "Scranton", role: "member" }]);
  });

  it("does nothing more when the user is already in the group, and keeps an admin an admin", async () => {
    const michael = await siteAdmin();
    const scranton = await createGroup(michael);
    const pam = await signedIn();
    await join(pam, scranton.inviteCode);

    expect((await join(pam, scranton.inviteCode)).status).toBe(200);
    expect(await memberships(pam)).toHaveLength(1);
    expect((await join(michael, scranton.inviteCode)).body).toMatchObject({ group: { role: "admin" } });
    expect(await memberships(michael)).toEqual([expect.objectContaining({ role: "admin" })]);
  });

  it("joins today's league with the shared code, without storing the registry", async () => {
    const pam = await signedIn();
    const res = await join(pam, SHARED_SECRET);

    expect(res.body).toEqual({ group: { groupId: "legacy", slug: "office", name: "Office", role: "member" } });
    expect(storedGroups()).toBeUndefined();
  });

  it("can't join today's league by code without a shared code", async () => {
    vi.stubEnv("PONGHUB_SHARED_SECRET", "");
    vi.stubEnv("PONGHUB_AUTH_SECRET", "integration-signing-key");
    const pam = await signedIn();
    expect((await join(pam, "")).status).toBe(400);
    expect((await join(pam, "undefined")).status).toBe(400);
  });

  it("uses today's league's own code once it has one, instead of the shared code", async () => {
    seedGroups([{ id: "legacy", slug: "office", name: "Office", keyPrefix: "", inviteCode: "new-office-code", createdAt: null }]);
    const pam = await signedIn();

    expect((await join(pam, SHARED_SECRET)).status).toBe(400);
    expect((await join(pam, "new-office-code")).body).toMatchObject({ group: { groupId: "legacy", slug: "office" } });
  });

  it("refuses a wrong or missing code without naming any group", async () => {
    await createGroup(await siteAdmin());
    const pam = await signedIn();

    for (const code of ["nope", "", 42, undefined]) {
      const res = await join(pam, code);
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).not.toMatch(/Scranton|scranton|Office/);
    }
    expect((await join(pam, "nope")).body).toEqual({ error: "Wrong invite code" });
    expect(await memberships(pam)).toEqual([]);
  });
});

describe("signing up with an invite code", () => {
  it("joins that group as a member", async () => {
    const scranton = await createGroup(await siteAdmin());
    const pam = browser();
    const res = await pam.signUp({ inviteCode: scranton.inviteCode });

    expect(res.status).toBe(201);
    expect(res.body.user?.memberships).toEqual([{ groupId: scranton.id, slug: "scranton", name: "Scranton", role: "member" }]);
    expect(await memberships(pam)).toEqual(res.body.user?.memberships);
  });

  it("ignores an empty code", async () => {
    const res = await browser().signUp({ inviteCode: "  " });
    expect(res.status).toBe(201);
    expect(res.body.user?.memberships).toEqual([]);
  });

  it("refuses a wrong code and creates no account", async () => {
    const pam = browser();
    const res = await pam.signUp({ inviteCode: "nope" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Wrong invite code" });
    expect(pam.cookie).toBeNull();
    expect((await browser().signIn()).status).toBe(401);
    expect((await browser().signUp()).status).toBe(201);
  });
});

describe("limits", () => {
  it("blocks a user after 10 wrong codes from anywhere, even the right one", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    const scranton = await createGroup(await siteAdmin());
    const pam = await signedIn();
    for (let i = 0; i < 10; i++) {
      const elsewhere = browser({ ip: `198.51.100.${i}` });
      await elsewhere.signIn();
      expect((await join(elsewhere, `wrong-${i}`)).status).toBe(400);
    }

    const blocked = await join(pam, scranton.inviteCode);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: "Too many wrong invite codes. Try again in 15 minutes." });
    expect(blocked.headers.get("Retry-After")).toBe("900");
    expect(await memberships(pam)).toEqual([]);

    vi.setSystemTime(new Date("2026-12-10T12:15:00Z"));
    expect((await join(pam, scranton.inviteCode)).status).toBe(200);
  });

  it("blocks an IP after 10 wrong codes, whoever tries them, counting sign-ups", async () => {
    const scranton = await createGroup(await siteAdmin());
    for (let i = 0; i < 5; i++) {
      expect((await join(await signedIn({ email: `guess${i}@dunder.test` }, "203.0.113.66"), "nope")).status).toBe(400);
      expect((await browser({ ip: "203.0.113.66" }).signUp({ email: `x${i}@dunder.test`, inviteCode: "nope" })).status).toBe(400);
    }

    const pam = await signedIn({}, "203.0.113.67");
    const sameIp = browser({ ip: "203.0.113.66" });
    expect((await sameIp.signIn("guess0@dunder.test")).status).toBe(200);
    expect((await join(sameIp, scranton.inviteCode)).status).toBe(429);
    expect((await sameIp.signUp({ email: "jim@dunder.test", inviteCode: scranton.inviteCode })).status).toBe(429);
    expect((await join(pam, scranton.inviteCode)).status).toBe(200);
  });

  it("allows 10 sign-ups an hour from one IP", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    for (let i = 0; i < 10; i++) {
      expect((await browser({ ip: "203.0.113.70" }).signUp({ email: `p${i}@dunder.test` })).status).toBe(201);
    }

    const blocked = await browser({ ip: "203.0.113.70" }).signUp({ email: "late@dunder.test" });
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: "Too many sign-ups from this network. Try again in 60 minutes." });
    expect(blocked.headers.get("Retry-After")).toBe("3600");
    expect((await browser({ ip: "203.0.113.71" }).signUp({ email: "late@dunder.test" })).status).toBe(201);

    vi.setSystemTime(new Date("2026-12-10T13:00:00Z"));
    expect((await browser({ ip: "203.0.113.70" }).signUp({ email: "later@dunder.test" })).status).toBe(201);
  });
});
