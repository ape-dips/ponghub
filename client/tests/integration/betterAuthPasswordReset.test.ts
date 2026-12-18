import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrateAuthDatabase } from "./harness/authDatabase";
import { fakeMail, linkIn } from "./harness/mail";
import { emailBrowser, newKari, type ErrorBody } from "./harness/betterAuth";
import { resetFeatureToggleCache } from "@/lib/featureToggles";
import { testPassword } from "../fixtures/passwords";

// Resetting a forgotten password by email (#357), with Better Auth's own
// endpoints: request-password-reset emails a link, the link opens our
// /reset-password page with ?token= (or ?error=INVALID_TOKEN), and
// reset-password sets the new password and ends every session the user had.

const NEW_PASSWORD = testPassword();
const SAME_ANSWER = { status: true, message: "If this email exists in our system, check your email for the reset link" };
const LINK = /^http:\/\/localhost:3000\/backend\/auth\/reset-password\/([\w-]+)\?callbackURL=%2Freset-password$/;

let mail: ReturnType<typeof fakeMail>;

beforeAll(migrateAuthDatabase);
beforeEach(() => {
  mail = fakeMail();
});
afterEach(() => {
  mail.restore();
  vi.useRealTimers();
});

/** Kari, signed up, verified and signed in. */
async function signedInKari() {
  const kari = emailBrowser();
  expect((await kari.signUp()).status).toBe(200);
  expect((await kari.open(linkIn(mail.to(kari.account.email)[0]))).status).toBe(302);
  return kari;
}

type Browser = ReturnType<typeof emailBrowser>;
const requestReset = <T = typeof SAME_ANSWER>(browser: Browser, email?: string, redirectTo?: string) =>
  browser.requestPasswordReset<T>(email, redirectTo);
const resetPassword = <T = { status: boolean }>(browser: Browser, token: string, newPassword = NEW_PASSWORD) =>
  browser.resetPassword<T>(token, newPassword);

/** Asks for a reset and answers the link in the email. */
async function resetLink(browser: Browser): Promise<string> {
  const before = mail.to(browser.account.email).length;
  expect((await requestReset(browser)).status).toBe(200);
  const sent = mail.to(browser.account.email);
  expect(sent).toHaveLength(before + 1);
  return linkIn(sent.at(-1)!);
}

const tokenIn = (link: string) => LINK.exec(link)![1];

describe("asking for a reset", () => {
  it("emails a link that opens the reset page with its token", async () => {
    const kari = await signedInKari();

    const res = await requestReset(kari);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(SAME_ANSWER);
    const [, sent] = mail.to(kari.account.email);
    expect(sent.subject).toBe("Reset your PongHub password");
    expect(sent.text).toContain("The link works for 1 hour.");
    const link = linkIn(sent);
    expect(link).toMatch(LINK);

    const opened = await kari.open(link);
    expect(opened.status).toBe(302);
    expect(opened.headers.get("location")).toBe(`http://localhost:3000/reset-password?token=${tokenIn(link)}`);
  });

  it("answers the same for an email nobody has, and sends nothing", async () => {
    const nobody = emailBrowser();

    const res = await requestReset(nobody);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(SAME_ANSWER);
    expect(mail.sent).toEqual([]);
  });

  it("refuses a malformed email with the code the form puts under the field", async () => {
    const res = await requestReset<ErrorBody>(emailBrowser(), "not-an-email");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
    expect(res.body.message).toMatch(/^\[body\.email\]/);
  });

  it("refuses a link that returns to another site", async () => {
    const kari = await signedInKari();
    const res = await requestReset(kari, kari.account.email, "https://evil.test/reset-password");
    expect(res.status).toBe(403);
    expect(mail.to(kari.account.email)).toHaveLength(1);
  });

  it("allows 3 requests a minute from one client IP, Better Auth's default", async () => {
    const fromOneIp = emailBrowser({ ip: "198.51.100.30" });
    for (let attempt = 0; attempt < 3; attempt++) {
      expect((await requestReset(fromOneIp)).status).toBe(200);
    }
    expect((await requestReset(fromOneIp)).status).toBe(429);
    expect((await requestReset(emailBrowser({ ip: "198.51.100.31" }))).status).toBe(200);
  });
});

describe("choosing a new password", () => {
  it("sets it, ends every session the user had, and the old password stops working", async () => {
    const kari = await signedInKari();
    const onPhone = emailBrowser({ account: kari.account });
    expect((await onPhone.signIn()).status).toBe(200);
    const link = await resetLink(emailBrowser({ account: kari.account }));

    const res = await resetPassword(kari, tokenIn(link));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: true });
    for (const browser of [kari, onPhone]) expect((await browser.session()).body).toBeNull();
    const fresh = emailBrowser({ account: kari.account });
    expect((await fresh.signIn<ErrorBody>()).body.code).toBe("INVALID_EMAIL_OR_PASSWORD");
    expect((await fresh.signIn(kari.account.email, NEW_PASSWORD)).status).toBe(200);
  });

  it("works once: the used link opens the page with INVALID_TOKEN", async () => {
    const kari = await signedInKari();
    const link = await resetLink(kari);
    expect((await resetPassword(kari, tokenIn(link))).status).toBe(200);

    const again = await resetPassword<ErrorBody>(kari, tokenIn(link), testPassword());
    expect(again.status).toBe(400);
    expect(again.body.code).toBe("INVALID_TOKEN");

    const opened = await kari.open(link);
    expect(opened.headers.get("location")).toBe("http://localhost:3000/reset-password?error=INVALID_TOKEN");
  });

  it("refuses a link older than an hour", async () => {
    const kari = await signedInKari();
    const link = await resetLink(kari);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61 * 60 * 1000 });

    expect((await kari.open(link)).headers.get("location")).toBe("http://localhost:3000/reset-password?error=INVALID_TOKEN");
    const res = await resetPassword<ErrorBody>(kari, tokenIn(link));
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_TOKEN");
  });

  it("refuses a password under 8 characters and keeps the link usable", async () => {
    const kari = await signedInKari();
    const link = await resetLink(kari);

    const short = await resetPassword<ErrorBody>(kari, tokenIn(link), "short");
    expect(short.status).toBe(400);
    expect(short.body.code).toBe("PASSWORD_TOO_SHORT");
    expect((await kari.session()).body).not.toBeNull();

    expect((await resetPassword(kari, tokenIn(link))).status).toBe(200);
  });
});

describe("while the accounts toggle is off (production)", () => {
  it.each([
    ["/backend/auth/request-password-reset", { email: "kari@nordlys.test", redirectTo: "/reset-password" }],
    ["/backend/auth/reset-password", { token: "anything", newPassword: NEW_PASSWORD }],
  ])("POST %s doesn't exist", async (path, body) => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();
    const res = await emailBrowser({ account: newKari() }).send("POST", path, body);
    expect(res.status).toBe(404);
    expect(mail.sent).toEqual([]);
  });
});
