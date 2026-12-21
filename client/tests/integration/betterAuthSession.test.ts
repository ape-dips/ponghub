import crypto from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAuthUser, migrateAuthDatabase } from "./harness/authDatabase";
import { fakeMail, linkIn } from "./harness/mail";
import { emailBrowser, type SignUpBody } from "./harness/betterAuth";
import { createLeague, members, siteAdmin, type CreatedLeague } from "./harness/leagues";
import { forgetAccount, setMembership, storedAccount } from "./harness/seed";
import type { AccountBody } from "./harness/accounts";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// The session comes from Better Auth (#354): our routes read who is signed in
// from its session, and its user id keys the account's record in Redis
// (memberships, player links, `user:<id>` site admins). The hand-written
// session cookie it replaced is ignored since #356.
// Accounts live in Postgres and memberships in Redis, so the two can drift; the
// consistency rules in #364 say pages skip what's missing instead of breaking.

let mail: ReturnType<typeof fakeMail>;

beforeAll(migrateAuthDatabase);
beforeEach(() => {
  mail = fakeMail();
});
afterEach(() => mail.restore());

type Kari = ReturnType<typeof emailBrowser> & { id: string };

/** Signs up with Better Auth, opens the verification link and signs in. */
async function signedInKari(): Promise<Kari> {
  const kari = emailBrowser();
  const signUp = await kari.signUp<SignUpBody>();
  expect(signUp.status).toBe(200);
  expect((await kari.open(linkIn(mail.to(kari.account.email)[0]))).status).toBe(302);
  expect((await kari.signIn()).status).toBe(200);
  return Object.assign(kari, { id: signUp.body.user.id });
}

/** Our own session route, which the UI reads. */
const session = (who: Pick<Kari, "send">) => who.send<AccountBody>("GET", "/backend/auth/session");
const join = (who: Kari, code: string) => who.send<{ league?: unknown; error?: string }>("POST", "/backend/leagues/join", { code });
const leagues = (who: Awaited<ReturnType<typeof siteAdmin>>) =>
  who.get<{ leagues?: { id: string; members: number }[] }>("/backend/leagues");
const accounts = (who: Awaited<ReturnType<typeof siteAdmin>>, q: string) =>
  who.get<{ accounts?: { id: string; name: string; email: string | null }[] }>(`/backend/admin/accounts?q=${q}`);

describe("GET /backend/auth/session", () => {
  it("shows a Better Auth user the way it shows an account, keyed by Better Auth's id", async () => {
    const kari = await signedInKari();

    const res = await session(kari);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      user: { id: kari.id, name: "Kari", email: kari.account.email, siteAdmin: false, memberships: [] },
    });
  });

  it("is signed out once Better Auth signs out", async () => {
    const kari = await signedInKari();
    expect((await kari.signOut()).status).toBe(200);

    expect((await session(kari)).body).toEqual({ user: null });
  });

  it("is signed out with a session cookie Better Auth didn't sign", async () => {
    const kari = await signedInKari();
    const [name, value] = kari.cookieValue()!.split("=");
    kari.setCookie(name, `${value.slice(0, -4)}AAAA`);

    expect((await session(kari)).body).toEqual({ user: null });
  });

  it("shows the leagues the user is in, and skips a membership in a league that no longer exists", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const kari = await signedInKari();
    expect((await join(kari, harstad.inviteCode)).status).toBe(200);
    setMembership(kari.id, "gone", "admin");

    const res = await session(kari);

    expect(res.status).toBe(200);
    expect(res.body.user!.memberships).toEqual([{ leagueId: harstad.id, name: harstad.name, role: "member", playerId: expect.any(Number) }]);
  });
});

/**
 * A session cookie from the hand-written sign-in (#257, removed in #356): a v2
 * token for `userId`, signed the way it was, with PONGHUB_AUTH_SECRET (setup.ts).
 */
function oldSessionCookie(userId: string): string {
  const key = Buffer.from(crypto.hkdfSync("sha256", "integration-auth-secret", "ponghub-tokens", "session-v2", 32));
  const iat = Math.floor(Date.now() / 1000);
  const payload = { v: 2, type: "session", sub: userId, ver: 0, iat, exp: iat + 3600 };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${crypto.createHmac("sha256", key).update(encoded).digest("base64url")}`;
}

describe("the hand-written session cookie (#356)", () => {
  it("signs nobody in: a request with only the old cookie is anonymous", async () => {
    const kari = await signedInKari();
    setMembership(kari.id, "legacy", "admin");
    const old = emailBrowser();
    old.setCookie("ponghub_session", oldSessionCookie(kari.id));

    expect((await session(old)).body).toEqual({ user: null });
    expect((await old.send("POST", "/backend/players", { name: "Kari" })).status).toBe(401);
  });
});

describe("the account record in Redis", () => {
  it("is made, empty, when Better Auth creates the user", async () => {
    const kari = emailBrowser();
    const signUp = await kari.signUp<SignUpBody>();

    const record = storedAccount(signUp.body.user.id);
    expect(record).toMatchObject({ id: signUp.body.user.id, name: "Kari", memberships: [] });
    // The email is Better Auth's: the record doesn't keep its own copy.
    expect(record).not.toHaveProperty("email");
  });

  it("is made, empty, for a signed-in user who has none", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const kari = await signedInKari();
    forgetAccount(kari.id);

    expect((await session(kari)).body.user).toEqual({
      id: kari.id,
      name: "Kari",
      email: kari.account.email,
      siteAdmin: false,
      memberships: [],
    });
    expect((await join(kari, harstad.inviteCode)).status).toBe(200);
    expect((await session(kari)).body.user!.memberships).toEqual([{ leagueId: harstad.id, name: harstad.name, role: "member", playerId: expect.any(Number) }]);
  });

  it("is what PONGHUB_SITE_ADMINS names with user:<Better Auth id>", async () => {
    const kari = await signedInKari();
    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${kari.id}`);

    expect((await session(kari)).body.user!.siteAdmin).toBe(true);
    const created = await kari.send<{ league?: CreatedLeague }>("POST", "/backend/leagues", { name: "Narvik" });
    expect(created.status).toBe(201);
    const listed = await kari.send<{ members?: unknown[] }>("GET", `/backend/leagues/${created.body.league!.id}/members`);
    expect(listed.body.members).toEqual([
      { userId: kari.id, name: "Kari", email: kari.account.email, role: "admin", player: null },
    ]);
  });
});

describe("writes with a Better Auth session", () => {
  it("are authenticated, and authorized by the role in the league", async () => {
    const kari = await signedInKari();

    // Signed in but in no league: 403, not 401.
    expect((await kari.send("POST", "/backend/players", { name: "Kari" })).status).toBe(403);

    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${kari.id}`);
    expect((await kari.send("POST", "/backend/players", { name: "Kari" })).status).toBe(201);
  });

  it("are refused from another site", async () => {
    const kari = await signedInKari();
    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${kari.id}`);

    const res = await kari.send("POST", "/backend/players", { name: "Kari" }, { Origin: "https://evil.test" });

    expect(res.status).toBe(403);
  });

  it("count for nothing while the accounts toggle is off: only the shared code writes", async () => {
    const kari = await signedInKari();
    vi.stubEnv("PONGHUB_SITE_ADMINS", `user:${kari.id}`);
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "false");
    resetFeatureToggleCache();

    expect((await kari.send("POST", "/backend/players", { name: "Kari" })).status).toBe(401);
    expect((await session(kari)).status).toBe(404);
  });
});

describe("a member whose Better Auth user is gone", () => {
  it("is left out of member lists, member counts and the account picker", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const kari = await signedInKari();
    expect((await join(kari, harstad.inviteCode)).status).toBe(200);
    expect((await members(lars, harstad.id)).body.members!.map((m) => m.name)).toEqual(["Lars", "Kari"]);

    await deleteAuthUser(kari.id);

    const listed = await members(lars, harstad.id);
    expect(listed.status).toBe(200);
    expect(listed.body.members!.map((m) => m.name)).toEqual(["Lars"]);
    expect((await leagues(lars)).body.leagues!.find((l) => l.id === harstad.id)!.members).toBe(1);
    expect((await accounts(lars, "kari")).body.accounts).toEqual([]);
  });
});
