import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrateAuthDatabase } from "./harness/authDatabase";
import { browser } from "./harness/accounts";
import { emailBrowser } from "./harness/betterAuth";
import { LARS, configureGitHub, fakeGitHub, signInWithGitHub } from "./harness/github";
import { createLeague, members, memberships, siteAdmin, type CreatedLeague } from "./harness/leagues";

// Create account's invite code with Continue with GitHub (#393): the dialog sends
// it through Better Auth's OAuth state (`additionalData`), and the new account
// joins that league once GitHub has made it. The account exists by then, so a
// wrong code can't refuse the sign-up: it joins nothing and counts against the IP,
// like a wrong code at email sign-up or joining (betterAuthSignUp.test.ts). A
// GitHub sign-in to an account that exists doesn't look at the code at all.

const IP = "203.0.113.95";
const NEW_USER = "/players?github=invite";

let github: ReturnType<typeof fakeGitHub>;

beforeAll(migrateAuthDatabase);
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-21T12:00:00Z"), toFake: ["Date"] });
  configureGitHub();
  github = fakeGitHub();
});
afterEach(() => {
  github.restore();
  vi.useRealTimers();
});

/** A GitHub sign-up or sign-in from Create account, with `inviteCode` typed. */
function fromCreateAccount(inviteCode: string, ip = IP) {
  const who = browser({ ip });
  const res = signInWithGitHub(who, { callbackURL: "/players?github=signin", newUserCallbackURL: NEW_USER, additionalData: { inviteCode } });
  return { who, res };
}

/** Ten wrong codes from `ip` at email sign-up: the IP is blocked. */
async function blockIp(ip: string) {
  for (let i = 0; i < 10; i++) expect((await emailBrowser({ realIp: ip }).signUp({ inviteCode: `wrong-${i}` })).status).toBe(400);
}

/** Whether the right code still works from `ip`, at email sign-up. */
async function ipMayJoin(ip: string, league: CreatedLeague) {
  return (await emailBrowser({ realIp: ip }).signUp({ inviteCode: league.inviteCode })).status === 200;
}

describe("a GitHub sign-up with an invite code", () => {
  it("joins the league as a member, with a player named after the GitHub profile", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);

    const { who, res } = fromCreateAccount(` ${harstad.inviteCode} `);

    expect((await res).headers.get("location")).toBe(NEW_USER);
    expect(await memberships(who)).toEqual([{ leagueId: harstad.id, name: "Harstad", role: "member", playerId: expect.any(Number) }]);
    const id = (await who.session()).body.user!.id;
    const member = (await members(lars, harstad.id)).body.members?.find((m) => m.userId === id);
    expect(member).toMatchObject({ name: LARS.name, role: "member", player: { name: LARS.name, createdForAccount: true } });
  });

  it("makes the account but joins nothing with a wrong code, and counts the code against the IP", async () => {
    const harstad = await createLeague(await siteAdmin());

    const { who, res } = fromCreateAccount("nope");

    expect((await res).headers.get("location")).toBe(NEW_USER);
    expect((await who.session()).body.user).toMatchObject({ name: LARS.name, memberships: [] });
    // That was one wrong code: nine more from the IP and it's blocked.
    for (let i = 0; i < 9; i++) expect((await emailBrowser({ realIp: IP }).signUp({ inviteCode: `wrong-${i}` })).status).toBe(400);
    expect(await ipMayJoin(IP, harstad)).toBe(false);
  });

  it("joins nothing from a blocked IP, even with the right code", async () => {
    const harstad = await createLeague(await siteAdmin());
    await blockIp(IP);

    const { who, res } = fromCreateAccount(harstad.inviteCode);

    expect((await res).status).toBe(302);
    expect((await who.session()).body.user).toMatchObject({ name: LARS.name, memberships: [] });
  });

  it("ignores a blank code, and doesn't count it", async () => {
    const harstad = await createLeague(await siteAdmin());

    const { who, res } = fromCreateAccount("  ");

    expect((await res).status).toBe(302);
    expect(await memberships(who)).toEqual([]);
    for (let i = 0; i < 9; i++) await emailBrowser({ realIp: IP }).signUp({ inviteCode: `wrong-${i}` });
    expect(await ipMayJoin(IP, harstad)).toBe(true);
  });
});

describe("the return of a GitHub sign-in without an invite code (#423)", () => {
  // Every start asks for a new account's return marked `github=new`, so the page can say an account was made.
  const START = { callbackURL: "/players?github=signin", newUserCallbackURL: "/players?github=new" };

  it("sends a new account to the new-account mark", async () => {
    const who = browser({ ip: IP });

    const res = await signInWithGitHub(who, START);

    expect(res.headers.get("location")).toBe("/players?github=new");
    expect(await memberships(who)).toEqual([]);
  });

  it("sends an account that exists to the plain sign-in mark", async () => {
    await signInWithGitHub(browser(), START);

    const res = await signInWithGitHub(browser({ ip: IP }), START);

    expect(res.headers.get("location")).toBe("/players?github=signin");
  });
});

describe("a GitHub sign-in to an account that exists", () => {
  it("doesn't join the league of the code typed in Create account", async () => {
    const harstad = await createLeague(await siteAdmin());
    const first = browser();
    await signInWithGitHub(first);

    const { who, res } = fromCreateAccount(harstad.inviteCode);

    expect((await res).headers.get("location")).toBe("/players?github=signin");
    expect(await memberships(who)).toEqual([]);
  });

  it("doesn't count a wrong code", async () => {
    const harstad = await createLeague(await siteAdmin());
    await signInWithGitHub(browser());

    for (let i = 0; i < 10; i++) await fromCreateAccount(`wrong-${i}`).res;

    expect(await ipMayJoin(IP, harstad)).toBe(true);
  });
});
