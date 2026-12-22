import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NORA, browser, type AuthErrorBody } from "./harness/accounts";
import { LARS as GITHUB_LARS, configureGitHub, connectGitHub, fakeGitHub, signInWithGitHub } from "./harness/github";
import { INGRID, configureOidc, fakeOidc, signInWith } from "./harness/oidc";
import { signedUp } from "./harness/leagues";
import { linkSince, outboxSize } from "./harness/outbox";
import { fakeMail } from "./harness/mail";
import { testPassword } from "../fixtures/passwords";

// Your sign-in methods in Settings > Profile (#361), through Better Auth's own
// endpoints: list-accounts lists them, link-social connects a provider,
// unlink-account disconnects one (never the last), and a password is set with
// the reset link, which adds one to an account that has none. Microsoft can't be
// connected to an account that exists: Better Auth refuses to link an email that
// isn't verified, and Microsoft's never counts as verified (#360, #364).

type Browser = ReturnType<typeof browser>;
type Listed = { id: string; providerId: string; accountId: string; userId: string; scopes: string[] };

let github: ReturnType<typeof fakeGitHub>;
let oidc: ReturnType<typeof fakeOidc>;

beforeEach(() => {
  configureGitHub();
  configureOidc("google", "microsoft");
  // One fake answers each provider: GitHub's checks its own URLs and hands the rest to the OIDC fake.
  oidc = fakeOidc();
  github = fakeGitHub();
});
afterEach(() => {
  github.restore();
  oidc.restore();
  vi.useRealTimers();
});

const list = (who: Browser) => who.get<Listed[] & AuthErrorBody>("/backend/auth/list-accounts");
const providers = async (who: Browser) => (await list(who)).body.map((a) => a.providerId).sort();
const unlink = (who: Browser, accountId: string, headers: Record<string, string> = {}) =>
  who.send<{ status?: boolean } & AuthErrorBody>("POST", "/backend/auth/unlink-account", { accountId }, headers);
const idOf = async (who: Browser, providerId: string) => (await list(who)).body.find((a) => a.providerId === providerId)!.id;
const exportData = (who: Browser) => who.get<Record<string, unknown>>("/backend/auth/me/export");
const signInMethods = async (who: Browser) => (await who.get<{ signInMethods?: string[] }>("/backend/auth/me")).body.signInMethods;
const freshUntil = async (who: Browser) => (await who.get<{ freshUntil?: string | null }>("/backend/auth/me")).body.freshUntil;
const DAY = 24 * 60 * 60 * 1000;

describe("listing them", () => {
  it("lists each method the account signs in with, never a token or password", async () => {
    const nora = await signedUp(NORA);
    await connectGitHub(nora);

    const res = await list(nora);

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body.map((a) => a.providerId).sort()).toEqual(["credential", "github"]);
    expect(res.body.find((a) => a.providerId === "github")!.accountId).toBe(String(GITHUB_LARS.id));
    expect(JSON.stringify(res.body)).not.toMatch(/accessToken|refreshToken|idToken|password"/);
  });

  it("needs a session", async () => {
    expect((await list(browser())).status).toBe(401);
  });

  it("are in the account export", async () => {
    const nora = await signedUp(NORA);
    await connectGitHub(nora);
    await signInWith("google", nora, { link: true });

    expect((await exportData(nora)).body).toMatchObject({
      account: { github: { id: GITHUB_LARS.id } },
      signInMethods: ["password", "google", "github"],
    });
  });
});

describe("disconnecting one", () => {
  it("disconnects GitHub from an account that also has a password, and frees it for another account", async () => {
    const nora = await signedUp(NORA);
    await connectGitHub(nora);

    const res = await unlink(nora, await idOf(nora, "github"));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: true });
    expect(await providers(nora)).toEqual(["credential"]);
    expect(await signInMethods(nora)).toEqual(["password"]);
    expect((await exportData(nora)).body).toMatchObject({ account: { github: null }, signInMethods: ["password"] });
    const ola = await signedUp({ email: "ola@nordlys.test", name: "Ola" }, "203.0.113.55");
    expect((await connectGitHub(ola)).headers.get("location")).toBe("/settings/profile");
    expect(await providers(ola)).toEqual(["credential", "github"]);
  });

  it("disconnects Google", async () => {
    const nora = await signedUp(NORA);
    await signInWith("google", nora, { link: true });
    expect(await providers(nora)).toEqual(["credential", "google"]);

    expect((await unlink(nora, await idOf(nora, "google"))).status).toBe(200);
    expect(await providers(nora)).toEqual(["credential"]);
  });

  it("removes the password of an account that also signs in with GitHub: signing in with it stops working", async () => {
    const nora = await signedUp(NORA);
    await connectGitHub(nora);

    expect((await unlink(nora, await idOf(nora, "credential"))).status).toBe(200);

    expect(await providers(nora)).toEqual(["github"]);
    expect((await browser({ ip: "203.0.113.56" }).signIn()).status).toBe(401);
  });

  it("refuses the last one: 400, and it stays", async () => {
    const lars = browser();
    await signInWithGitHub(lars);

    const res = await unlink(lars, await idOf(lars, "github"));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("FAILED_TO_UNLINK_LAST_ACCOUNT");
    expect(await providers(lars)).toEqual(["github"]);
  });

  it("refuses another account's method: 400, and it stays", async () => {
    const lars = browser();
    await signInWithGitHub(lars);
    const nora = await signedUp(NORA);
    await signInWith("google", nora, { link: true });

    const res = await unlink(nora, await idOf(lars, "github"));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("ACCOUNT_NOT_FOUND");
    expect(await providers(lars)).toEqual(["github"]);
  });

  it("refuses a request from another site", async () => {
    const nora = await signedUp(NORA);
    await connectGitHub(nora);

    const res = await unlink(nora, await idOf(nora, "github"), { Origin: "https://evil.test" });

    expect(res.status).toBe(403);
    expect(await providers(nora)).toEqual(["credential", "github"]);
  });

  it("wants a session signed in within the last day", async () => {
    const nora = await signedUp(NORA);
    await connectGitHub(nora);
    const id = await idOf(nora, "github");
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 25 * 60 * 60 * 1000 });

    const res = await unlink(nora, id);

    expect(res.status).toBe(403);
    expect(res.body.code).toBe("SESSION_NOT_FRESH");
    expect(await providers(nora)).toEqual(["credential", "github"]);
  });

  it("needs a session", async () => {
    expect((await unlink(browser(), "anything")).status).toBe(401);
  });

  it("GET /backend/auth/me says until when the session can: a day after it signed in, and a new sign-in starts the day again", async () => {
    const before = Date.now();
    const nora = await signedUp(NORA);
    const after = Date.now();

    const until = Date.parse((await freshUntil(nora)) ?? "");
    expect(until).toBeGreaterThanOrEqual(before + DAY);
    expect(until).toBeLessThanOrEqual(after + DAY);

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + DAY + 60 * 60 * 1000 });
    expect(Date.parse((await freshUntil(nora)) ?? "")).toBe(until);
    await connectGitHub(nora);
    expect((await unlink(nora, await idOf(nora, "github"))).body.code).toBe("SESSION_NOT_FRESH");

    const again = browser({ ip: "203.0.113.58" });
    expect((await again.signIn()).status).toBe(200);
    expect(Date.parse((await freshUntil(again)) ?? "")).toBe(Date.now() + DAY);
    expect((await unlink(again, await idOf(again, "github"))).status).toBe(200);
  });

  it("is Better Auth's endpoint now: the old DELETE /backend/auth/github is gone", async () => {
    const nora = await signedUp(NORA);
    await connectGitHub(nora);

    expect((await nora.send("DELETE", "/backend/auth/github")).status).toBe(405);
    expect(await providers(nora)).toEqual(["credential", "github"]);
  });
});

describe("connecting one", () => {
  it("can't connect Microsoft to an account that exists: Better Auth refuses, and nothing is added", async () => {
    const nora = await signedUp(NORA);

    const res = await signInWith("microsoft", nora, { link: true });

    expect(res.status).toBe(302);
    expect(new URL(res.headers.get("location")!, "http://localhost").searchParams.get("error")).toBe("unable_to_link_account");
    expect(await providers(nora)).toEqual(["credential"]);
  });

  it("sets a password with the reset link on an account made with Google, which then signs in with it", async () => {
    const ingrid = browser();
    await signInWith("google", ingrid);
    expect(await providers(ingrid)).toEqual(["google"]);
    const password = testPassword();

    const since = outboxSize();
    const asked = await ingrid.post("/backend/auth/request-password-reset", { email: INGRID.email, redirectTo: "/reset-password" });
    expect(asked.status).toBe(200);
    const token = /\/reset-password\/([\w-]+)\?/.exec(linkSince(since, INGRID.email) ?? "")?.[1];
    expect(token).toBeTruthy();
    expect((await ingrid.post("/backend/auth/reset-password", { token, newPassword: password })).status).toBe(200);

    const again = browser({ ip: "203.0.113.57" });
    expect((await again.signIn(INGRID.email, password)).status).toBe(200);
    expect(await providers(again)).toEqual(["credential", "google"]);
  });

  it("emails an account with no password a link to add one, not to reset it", async () => {
    const ingrid = browser();
    await signInWith("google", ingrid);
    oidc.restore();
    const mail = fakeMail();
    try {
      expect((await ingrid.post("/backend/auth/request-password-reset", { email: INGRID.email, redirectTo: "/reset-password" })).status).toBe(200);
      const [sent] = mail.to(INGRID.email);
      expect(sent.subject).toBe("Add a password to your PongHub account");
      expect(sent.text).toContain("Open this link to add a password to your PongHub account:");
      expect(sent.text).toContain("The link works for 1 hour. If you did not ask for this, ignore this email.");
      expect(sent.text).not.toContain("stays the same");
    } finally {
      mail.restore();
    }
  });

  it("emails an account with a password the reset link as before", async () => {
    github.restore();
    oidc.restore();
    const mail = fakeMail();
    try {
      const nora = await signedUp(NORA);
      expect((await nora.post("/backend/auth/request-password-reset", { email: NORA.email, redirectTo: "/reset-password" })).status).toBe(200);
      expect(mail.to(NORA.email).map((sent) => sent.subject)).toContain("Reset your PongHub password");
    } finally {
      mail.restore();
    }
  });
});
