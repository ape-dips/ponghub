import { createHash } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrateAuthDatabase } from "./harness/authDatabase";
import { fakeMail, linkIn } from "./harness/mail";
import { emailBrowser, type ErrorBody } from "./harness/betterAuth";
import { LEAKED_PASSWORD, pwnedPasswords } from "./harness/pwnedPasswords";
import { testPassword } from "../fixtures/passwords";

// Leaked passwords are refused (#358) by Better Auth's haveIBeenPwned plugin, at
// sign-up, password change and reset. It sends Have I Been Pwned only the first
// 5 characters of the password's SHA-1 hash (harness/pwnedPasswords.ts fakes the
// service). The form shows the message under the password field.

const LEAKED = {
  code: "PASSWORD_COMPROMISED",
  message: "This password is in a known data breach. Choose a different one.",
};
const RANGE_URL = `https://api.pwnedpasswords.com/range/${createHash("sha1").update(LEAKED_PASSWORD).digest("hex").toUpperCase().slice(0, 5)}`;

let mail: ReturnType<typeof fakeMail>;

beforeAll(migrateAuthDatabase);
beforeEach(() => {
  mail = fakeMail();
});
afterEach(() => mail.restore());

async function signedInKari() {
  const kari = emailBrowser();
  expect((await kari.signUp()).status).toBe(200);
  expect((await kari.open(linkIn(mail.to(kari.account.email)[0]))).status).toBe(302);
  return kari;
}

const errorOf = (body: ErrorBody) => ({ code: body.code, message: body.message });

describe("a leaked password", () => {
  it("is refused at sign-up, and no account is made", async () => {
    const kari = emailBrowser();

    const res = await kari.signUp<ErrorBody>({ password: LEAKED_PASSWORD });

    expect(res.status).toBe(400);
    expect(errorOf(res.body)).toEqual(LEAKED);
    expect(mail.sent).toEqual([]);
    expect((await kari.signUp()).status).toBe(200);
  });

  it("is refused as a new password, and the old one keeps working", async () => {
    const kari = await signedInKari();

    const res = await kari.changePassword<ErrorBody>(kari.account.password, LEAKED_PASSWORD);

    expect(res.status).toBe(400);
    expect(errorOf(res.body)).toEqual(LEAKED);
    expect((await emailBrowser({ account: kari.account }).signIn()).status).toBe(200);
  });

  it("is refused on reset, and the link stays usable", async () => {
    const kari = await signedInKari();
    expect((await kari.requestPasswordReset()).status).toBe(200);
    const link = linkIn(mail.to(kari.account.email).at(-1)!);
    const token = new URL(link).pathname.split("/").at(-1)!;

    const res = await kari.resetPassword<ErrorBody>(token, LEAKED_PASSWORD);

    expect(res.status).toBe(400);
    expect(errorOf(res.body)).toEqual(LEAKED);
    expect((await kari.session()).body).not.toBeNull();
    expect((await kari.resetPassword(token, testPassword())).status).toBe(200);
  });
});

describe("what Have I Been Pwned is told", () => {
  it("only the first 5 characters of the password's SHA-1 hash", async () => {
    await emailBrowser().signUp<ErrorBody>({ password: LEAKED_PASSWORD });

    expect(pwnedPasswords.requests.map((request) => request.url)).toEqual([RANGE_URL]);
    expect(pwnedPasswords.requests[0].headers.get("add-padding")).toBe("true");
  });

  it("nothing when a password is only checked, as at sign-in", async () => {
    const kari = await signedInKari();
    const before = pwnedPasswords.requests.length;
    expect((await emailBrowser({ account: kari.account }).signIn()).status).toBe(200);
    expect(pwnedPasswords.requests).toHaveLength(before);
  });
});

describe("while Have I Been Pwned is down", () => {
  it("no new password is accepted, since it can't be checked", async () => {
    pwnedPasswords.goDown();
    const kari = emailBrowser();

    const res = await kari.signUp<ErrorBody>();

    expect(res.status).toBe(500);
    expect(mail.sent).toEqual([]);
  });
});
