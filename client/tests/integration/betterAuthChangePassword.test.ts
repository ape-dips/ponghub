import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrateAuthDatabase } from "./harness/authDatabase";
import { fakeMail, linkIn } from "./harness/mail";
import { emailBrowser, newKari, type ErrorBody } from "./harness/betterAuth";
import { resetFeatureToggleCache } from "@/lib/featureToggles";
import { testPassword } from "../fixtures/passwords";

// Changing your password in Settings > Privacy (#358), with Better Auth's
// /change-password: it needs the current password, and the new one ends every
// other session the user has. This browser stays signed in, with a new session.

const NEW_PASSWORD = testPassword();

let mail: ReturnType<typeof fakeMail>;

beforeAll(migrateAuthDatabase);
beforeEach(() => {
  mail = fakeMail();
});
afterEach(() => mail.restore());

/** Kari, signed up, verified and signed in, and signed in on a phone too. */
async function kariOnTwoDevices() {
  const kari = emailBrowser();
  expect((await kari.signUp()).status).toBe(200);
  expect((await kari.open(linkIn(mail.to(kari.account.email)[0]))).status).toBe(302);
  const phone = emailBrowser({ account: kari.account });
  expect((await phone.signIn()).status).toBe(200);
  return { kari, phone };
}

describe("changing the password", () => {
  it("sets it, ends the other sessions and keeps this browser signed in with a new session", async () => {
    const { kari, phone } = await kariOnTwoDevices();
    const before = kari.cookieValue();

    const res = await kari.changePassword(kari.account.password, NEW_PASSWORD);

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(kari.cookieValue()).not.toBe(before);
    expect((await kari.session()).body?.user.email).toBe(kari.account.email);
    expect((await phone.session()).body).toBeNull();
    const fresh = emailBrowser({ account: kari.account });
    expect((await fresh.signIn<ErrorBody>()).body.code).toBe("INVALID_EMAIL_OR_PASSWORD");
    expect((await fresh.signIn(kari.account.email, NEW_PASSWORD)).status).toBe(200);
  });

  it("ends the other sessions even when the request asks to keep them", async () => {
    const { kari, phone } = await kariOnTwoDevices();

    const res = await kari.changePassword(kari.account.password, NEW_PASSWORD, { revokeOtherSessions: false });

    expect(res.status).toBe(200);
    expect((await phone.session()).body).toBeNull();
    expect((await kari.session()).body).not.toBeNull();
  });

  it("refuses a wrong current password and changes nothing", async () => {
    const { kari, phone } = await kariOnTwoDevices();

    const res = await kari.changePassword<ErrorBody>(testPassword(), NEW_PASSWORD);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_PASSWORD");
    expect((await phone.session()).body).not.toBeNull();
    expect((await emailBrowser({ account: kari.account }).signIn()).status).toBe(200);
  });

  it("refuses a new password under 8 characters", async () => {
    const { kari } = await kariOnTwoDevices();
    const res = await kari.changePassword<ErrorBody>(kari.account.password, "short");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("PASSWORD_TOO_SHORT");
  });

  it("needs a session", async () => {
    const res = await emailBrowser().changePassword<ErrorBody>(testPassword(), NEW_PASSWORD);
    expect(res.status).toBe(401);
  });

  it("refuses a request from another site", async () => {
    const { kari, phone } = await kariOnTwoDevices();
    const res = await kari.send("POST", "/backend/auth/change-password", { currentPassword: kari.account.password, newPassword: NEW_PASSWORD }, { Origin: "https://evil.test" });
    expect(res.status).toBe(403);
    expect((await phone.session()).body).not.toBeNull();
  });
});

describe("while the accounts toggle is off (production)", () => {
  it("POST /backend/auth/change-password doesn't exist", async () => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();
    const res = await emailBrowser({ account: newKari() }).changePassword(testPassword(), NEW_PASSWORD);
    expect(res.status).toBe(404);
  });
});
