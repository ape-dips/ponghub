import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrateAuthDatabase } from "./harness/authDatabase";
import { fakeMail, linkIn } from "./harness/mail";
import { emailBrowser, newKari, type ErrorBody, type SignUpBody } from "./harness/betterAuth";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Email sign-up and sign-in on Better Auth (#353), at its catch-all under
// /backend/auth. The hand-written routes next to it (signup, signin, login, ...)
// keep working unchanged (accounts.test.ts, auth.test.ts).

let mail: ReturnType<typeof fakeMail>;

beforeAll(migrateAuthDatabase);
beforeEach(() => {
  mail = fakeMail();
});
afterEach(() => mail.restore());

/** Signs up, opens the verification link and signs in. */
async function verifiedAndSignedIn() {
  const kari = emailBrowser();
  expect((await kari.signUp()).status).toBe(200);
  expect((await kari.open(linkIn(mail.to(kari.account.email)[0]))).status).toBe(302);
  expect((await kari.signIn()).status).toBe(200);
  return kari;
}

describe("sign-up", () => {
  it("answers the same for a new and an existing email, and emails only the new one", async () => {
    const kari = newKari();
    const first = await emailBrowser({ account: kari }).signUp();
    const again = await emailBrowser({ account: kari }).signUp({ password: "someone-elses-password", name: "Not Kari" });

    for (const res of [first, again]) {
      expect(res.status).toBe(200);
      expect(res.body.token).toBeNull();
      expect(res.body.user).toMatchObject({ email: kari.email, emailVerified: false });
      expect(res.headers.getSetCookie()).toEqual([]);
    }
    expect(Object.keys(again.body.user).sort()).toEqual(Object.keys(first.body.user).sort());
    expect(mail.to(kari.email)).toHaveLength(1);
    expect(mail.sent[0].subject).toBe("Verify your email for PongHub");
    expect(linkIn(mail.sent[0])).toMatch(/^http:\/\/localhost:3000\/backend\/auth\/verify-email\?token=/);
  });

  it("refuses a password under 8 characters", async () => {
    const res = await emailBrowser().signUp<ErrorBody>({ password: "short" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("PASSWORD_TOO_SHORT");
    expect(mail.sent).toEqual([]);
  });

  it("refuses a request from another site", async () => {
    const res = await emailBrowser({ origin: "https://evil.test" }).signUp();
    expect(res.status).toBe(403);
    expect(mail.sent).toEqual([]);
  });

  it("still answers when the email can't be sent", async () => {
    mail.set({ fail: { status: 422, name: "validation_error", message: "The ponghub.no domain is not verified." } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await emailBrowser().signUp();
    expect(res.status).toBe(200);
  });
});

describe("sign-in", () => {
  it("is refused with 403 until the email is verified", async () => {
    const kari = emailBrowser();
    await kari.signUp();

    const res = await kari.signIn<ErrorBody>();

    expect(res.status).toBe(403);
    expect(res.body.code).toBe("EMAIL_NOT_VERIFIED");
    expect(kari.cookieValue()).toBeNull();
  });

  it("works after opening the verification link, and the session shows who is signed in", async () => {
    const kari = emailBrowser();
    await kari.signUp();

    const verified = await kari.open(linkIn(mail.to(kari.account.email)[0]));
    expect(verified.status).toBe(302);
    expect(verified.headers.get("location")).toBe("/");
    // Opening the link signs this browser in (#355); a new one signs in with the password.
    expect(kari.cookieValue()).not.toBeNull();
    const elsewhere = emailBrowser({ account: kari.account });
    expect(elsewhere.cookieValue()).toBeNull();

    const res = await elsewhere.signIn();
    expect(res.status).toBe(200);
    expect(elsewhere.cookieValue()).not.toBeNull();

    const session = await elsewhere.session();
    expect(session.status).toBe(200);
    expect(session.body?.user).toMatchObject({ email: kari.account.email, name: "Kari", emailVerified: true });
  });

  it("refuses a wrong password with 401", async () => {
    const kari = await verifiedAndSignedIn();
    const res = await emailBrowser().signIn<ErrorBody>(kari.account.email, "not-karis-password");
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("INVALID_EMAIL_OR_PASSWORD");
  });
});

describe("sign-out", () => {
  it("ends the session on the server, so the old cookie signs nobody in", async () => {
    const kari = await verifiedAndSignedIn();
    const cookie = kari.cookieValue()!;

    expect((await kari.signOut()).status).toBe(200);
    expect(kari.cookieValue()).toBeNull();

    // Someone who copied the cookie before sign-out gets nobody.
    const [name, ...value] = cookie.split("=");
    kari.setCookie(name, value.join("="));
    const session = await kari.session();
    expect(session.status).toBe(200);
    expect(session.body).toBeNull();
  });
});

describe("rate limits", () => {
  it("allows 3 sign-in attempts per 10 seconds from one client IP, read from Vercel's header", async () => {
    const fromOneIp = emailBrowser({ ip: "198.51.100.7" });
    for (let attempt = 0; attempt < 3; attempt++) {
      expect((await fromOneIp.signIn(undefined, "wrong-password")).status).toBe(401);
    }

    const blocked = await fromOneIp.signIn();
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("X-Retry-After"))).toBeGreaterThan(0);

    expect((await emailBrowser({ ip: "198.51.100.8" }).signIn(undefined, "wrong-password")).status).toBe(401);
  });

  it("doesn't count requests without Vercel's client IP header (a local server)", async () => {
    const local = emailBrowser();
    for (let attempt = 0; attempt < 5; attempt++) {
      expect((await local.signIn(undefined, "wrong-password")).status).toBe(401);
    }
  });
});

describe("endpoints we don't use yet", () => {
  it.each([
    ["POST", "/backend/auth/sign-in/social"],
    ["POST", "/backend/auth/request-password-reset"],
    ["POST", "/backend/auth/reset-password"],
    ["POST", "/backend/auth/change-password"],
    ["POST", "/backend/auth/change-email"],
    ["POST", "/backend/auth/update-user"],
    ["POST", "/backend/auth/delete-user"],
    ["GET", "/backend/auth/list-sessions"],
    ["POST", "/backend/auth/revoke-other-sessions"],
    ["GET", "/backend/auth/list-accounts"],
    ["POST", "/backend/auth/link-social"],
  ] as const)("%s %s answers 404", async (method, path) => {
    const res = await emailBrowser().send(method, path, method === "GET" ? undefined : {});
    expect(res.status).toBe(404);
  });
});

describe("every answer", () => {
  it("is never cached", async () => {
    const kari = emailBrowser();
    const responses = [await kari.signUp(), await kari.signIn(), await kari.session(), await kari.send("GET", "/backend/auth/nope")];
    expect(responses.map((res) => res.headers.get("Cache-Control"))).toEqual(["no-store", "no-store", "no-store", "no-store"]);
  });
});

describe("while the accounts toggle is off (production)", () => {
  it.each([
    ["POST", "/backend/auth/sign-up/email"],
    ["POST", "/backend/auth/sign-in/email"],
    ["POST", "/backend/auth/sign-out"],
    ["GET", "/backend/auth/get-session"],
    ["GET", "/backend/auth/ok"],
  ] as const)("%s %s doesn't exist", async (method, path) => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();

    const res = await emailBrowser().send<SignUpBody>(method, path, method === "GET" ? undefined : newKari());

    expect(res.status).toBe(404);
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mail.sent).toEqual([]);
  });
});
