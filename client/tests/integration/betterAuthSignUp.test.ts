import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrateAuthDatabase } from "./harness/authDatabase";
import { fakeMail, linkIn } from "./harness/mail";
import { emailBrowser, type ErrorBody, type SignUpBody } from "./harness/betterAuth";
import { createLeague, members, siteAdmin } from "./harness/leagues";
import type { AccountBody } from "./harness/accounts";
import { testPassword } from "../fixtures/passwords";

// What the sign-in dialog needs from Better Auth's sign-up and sign-in (#355):
// an invite code that joins a league, refused before the account is made when
// it's wrong and counted against the IP like joining (leagueJoin.test.ts), our
// own name rules, a new link for an unverified sign-in, and a verification link
// that signs the user in on the page they signed up from.

let mail: ReturnType<typeof fakeMail>;

beforeAll(migrateAuthDatabase);
beforeEach(() => {
  mail = fakeMail();
});
afterEach(() => {
  mail.restore();
  vi.useRealTimers();
});

type Kari = ReturnType<typeof emailBrowser>;

/** Our own session route, which the UI reads. */
const session = (who: Kari) => who.send<AccountBody>("GET", "/backend/auth/session");

/** Opens the verification link and signs in. */
async function verifyAndSignIn(kari: Kari) {
  expect((await kari.open(linkIn(mail.to(kari.account.email)[0]))).status).toBe(302);
  expect((await kari.signIn()).status).toBe(200);
}

describe("an invite code at sign-up", () => {
  it("joins the league as a member, with a player named after the user", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const kari = emailBrowser();

    const res = await kari.signUp<SignUpBody>({ inviteCode: ` ${harstad.inviteCode} ` });
    expect(res.status).toBe(200);
    await verifyAndSignIn(kari);

    expect((await session(kari)).body.user?.memberships).toEqual([{ leagueId: harstad.id, name: "Harstad", role: "member" }]);
    const kariMember = (await members(lars, harstad.id)).body.members?.find((m) => m.userId === res.body.user.id);
    expect(kariMember).toMatchObject({ name: "Kari", role: "member", player: { name: "Kari", createdForAccount: true } });
  });

  it("refuses a wrong code before the account is made, and sends no email", async () => {
    const kari = emailBrowser();

    const res = await kari.signUp<ErrorBody>({ inviteCode: "nope" });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: "WRONG_INVITE_CODE", message: "Wrong invite code" });
    expect(mail.sent).toEqual([]);
    // No account: signing up again is a new account, which gets the email.
    expect((await kari.signUp()).status).toBe(200);
    expect(mail.to(kari.account.email)).toHaveLength(1);
  });

  it("says a short or long password is wrong before it looks at the code, and doesn't count the code", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-17T12:00:00Z"), toFake: ["Date"] });
    const harstad = await createLeague(await siteAdmin());
    const kari = emailBrowser({ realIp: "203.0.113.91" });

    for (const password of ["short", "x".repeat(129)]) {
      for (let attempt = 0; attempt < 6; attempt++) {
        const res = await kari.signUp<ErrorBody>({ password, inviteCode: "nope" });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe(password === "short" ? "PASSWORD_TOO_SHORT" : "PASSWORD_TOO_LONG");
      }
    }

    // Twelve refused sign-ups, none of them counted: the right code still joins.
    expect((await kari.signUp({ inviteCode: harstad.inviteCode })).status).toBe(200);
    expect(mail.to(kari.account.email)).toHaveLength(1);
  });

  it("ignores a blank code", async () => {
    const kari = emailBrowser();

    expect((await kari.signUp({ inviteCode: "  " })).status).toBe(200);
    await verifyAndSignIn(kari);

    expect((await session(kari)).body.user?.memberships).toEqual([]);
  });

  it("blocks an IP after 10 wrong codes, even the right one, counting joins", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-17T12:00:00Z"), toFake: ["Date"] });
    const harstad = await createLeague(await siteAdmin());
    const sentBefore = mail.sent.length;
    for (let i = 0; i < 10; i++) {
      expect((await emailBrowser({ realIp: "203.0.113.90" }).signUp({ inviteCode: `wrong-${i}` })).status).toBe(400);
    }

    const blocked = await emailBrowser({ realIp: "203.0.113.90" }).signUp<ErrorBody>({ inviteCode: harstad.inviteCode });

    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({ code: "TOO_MANY_INVITE_CODES", message: "Too many wrong invite codes. Try again in 15 minutes." });
    expect(blocked.headers.get("Retry-After")).toBe("900");
    expect(mail.sent.slice(sentBefore)).toEqual([]);
    expect((await emailBrowser({ realIp: "203.0.113.91" }).signUp({ inviteCode: harstad.inviteCode })).status).toBe(200);
  });

  it("doesn't add an account that already has the email to the league", async () => {
    const harstad = await createLeague(await siteAdmin());
    const kari = emailBrowser();
    expect((await kari.signUp()).status).toBe(200);
    await verifyAndSignIn(kari);

    const someoneElse = emailBrowser({ account: { ...kari.account, password: testPassword() } });
    expect((await someoneElse.signUp({ inviteCode: harstad.inviteCode })).status).toBe(200);

    expect((await session(kari)).body.user?.memberships).toEqual([]);
  });
});

describe("the name", () => {
  it("is refused when blank, with what to fix", async () => {
    const res = await emailBrowser().signUp<ErrorBody>({ name: "   " });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: "INVALID_NAME", message: "Enter your name" });
    expect(mail.sent).toEqual([]);
  });

  it("is saved without the spaces around it", async () => {
    const kari = emailBrowser();
    expect((await kari.signUp({ name: "  Kari Nordmann " })).status).toBe(200);
    await verifyAndSignIn(kari);

    expect((await session(kari)).body.user?.name).toBe("Kari Nordmann");
  });
});

describe("verifying the email", () => {
  it("sends a new link when an unverified user signs in", async () => {
    const kari = emailBrowser();
    expect((await kari.signUp()).status).toBe(200);

    const res = await kari.signIn<ErrorBody>();

    expect(res.status).toBe(403);
    expect(res.body.code).toBe("EMAIL_NOT_VERIFIED");
    expect(mail.to(kari.account.email)).toHaveLength(2);
  });

  it("signs the user in and returns them to the page they signed up on", async () => {
    const kari = emailBrowser();
    expect((await kari.signUp({ callbackURL: "/players" })).status).toBe(200);

    const opened = await kari.open(linkIn(mail.to(kari.account.email)[0]));

    expect(opened.status).toBe(302);
    expect(opened.headers.get("Location")).toBe("/players");
    expect((await session(kari)).body.user?.name).toBe("Kari");
  });
});

// The account menu's Sign out everywhere (#355) ends every Better Auth session the user has.
describe("signing out everywhere", () => {
  it("ends the user's sessions in every browser", async () => {
    const kari = emailBrowser();
    expect((await kari.signUp()).status).toBe(200);
    await verifyAndSignIn(kari);
    const phone = emailBrowser({ account: kari.account });
    expect((await phone.signIn()).status).toBe(200);

    expect((await kari.send("POST", "/backend/auth/revoke-sessions", {})).status).toBe(200);

    expect((await session(phone)).body).toEqual({ user: null });
    expect((await session(kari)).body).toEqual({ user: null });
  });
});
