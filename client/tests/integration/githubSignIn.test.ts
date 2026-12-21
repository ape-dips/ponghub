import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anonymous } from "./harness/api";
import { APP_ORIGIN, NORA, browser } from "./harness/accounts";
import {
  GITHUB_CLIENT_ID,
  GITHUB_CLIENT_SECRET,
  LARS,
  configureGitHub,
  connectGitHub,
  fakeGitHub,
  returnFromGitHub,
  signInWithGitHub,
  startGitHub,
} from "./harness/github";
import { migrateAuthDatabase } from "./harness/authDatabase";
import { emailBrowser, type ErrorBody } from "./harness/betterAuth";
import { testPassword } from "../fixtures/passwords";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Sign in with GitHub through Better Auth's GitHub provider (#359): start at
// /backend/auth/sign-in/social (the dialog) or /backend/auth/link-social
// (Settings' Connect), GitHub, then Better Auth's callback at
// /backend/auth/callback/github. A GitHub account is found by its numeric id;
// one that's new links to an existing account only when GitHub verified the
// email (#364's linking rule, trustedProviders empty).

const CALLBACK = `${APP_ORIGIN}/backend/auth/callback/github`;
let github: ReturnType<typeof fakeGitHub>;

beforeEach(() => {
  configureGitHub();
  github = fakeGitHub();
});

afterEach(() => github.restore());

type Browser = ReturnType<typeof browser>;
type Me = { signInMethods?: string[]; error?: string };
const me = (b: Browser) => b.get<Me>("/backend/auth/me");
const userIdOf = async (b: Browser) => (await b.session()).body.user?.id ?? null;

/** A browser signed in to a verified email account (Nora unless told otherwise). */
async function signedIn(account: { email?: string; name?: string } = {}): Promise<Browser> {
  const who = browser();
  const res = await who.signUp(account);
  if (!res.body.user) throw new Error(`sign-up: ${res.status} ${JSON.stringify(res.body)}`);
  return who;
}

describe("signing up with GitHub", () => {
  it("makes a new account from the GitHub profile and signs the browser in", async () => {
    const lars = browser();
    const res = await signInWithGitHub(lars, { callbackURL: "/players" });

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/players");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect((await lars.session()).body.user).toMatchObject({ name: LARS.name, email: "lars@github.test", siteAdmin: false, memberships: [] });
    expect((await me(lars)).body.signInMethods).toEqual(["github"]);
  });

  it("signs the same GitHub account in to the same account next time", async () => {
    const first = browser();
    await signInWithGitHub(first);
    const again = browser();
    await signInWithGitHub(again);

    expect(await userIdOf(again)).toBe(await userIdOf(first));
  });

  it("sends GitHub the client id, Better Auth's callback, a state and an S256 PKCE challenge", async () => {
    const { res, authorize } = await startGitHub(browser());

    expect(res.status).toBe(200);
    expect(authorize!.origin + authorize!.pathname).toBe("https://github.com/login/oauth/authorize");
    const params = authorize!.searchParams;
    expect(params.get("client_id")).toBe(GITHUB_CLIENT_ID);
    expect(params.get("redirect_uri")).toBe(CALLBACK);
    expect(params.get("state")).toBeTruthy();
    expect(params.get("code_challenge_method")).toBe("S256");
    expect(params.get("scope")).toBe("read:user user:email");
    expect(params.has("client_secret")).toBe(false);
  });

  it("exchanges the code with the client secret, the callback and the PKCE verifier", async () => {
    const b = browser();
    const { authorize } = await startGitHub(b);
    await returnFromGitHub(b, authorize!);

    expect(github.tokenRequests).toHaveLength(1);
    const sent = github.tokenRequests[0];
    expect(sent.get("client_id")).toBe(GITHUB_CLIENT_ID);
    expect(sent.get("client_secret")).toBe(GITHUB_CLIENT_SECRET);
    expect(sent.get("code")).toBe("the-code");
    expect(sent.get("redirect_uri")).toBe(CALLBACK);
    const challenge = crypto.createHash("sha256").update(sent.get("code_verifier")!).digest("base64url");
    expect(challenge).toBe(authorize!.searchParams.get("code_challenge"));
  });

  it("refuses a callback this browser didn't start, as when another site sends it there", async () => {
    const { authorize } = await startGitHub(browser());
    const victim = browser();
    const res = await returnFromGitHub(victim, authorize!);

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("error=");
    expect(github.tokenRequests).toHaveLength(0);
    expect(await userIdOf(victim)).toBeNull();
  });

  it("signs nobody in when GitHub refuses the code", async () => {
    github.set({ tokenError: { error: "bad_verification_code" } });
    const b = browser();
    const res = await signInWithGitHub(b);

    expect(res.headers.get("location")).toContain("error=");
    expect(await userIdOf(b)).toBeNull();
  });
});

describe("linking by email (#364)", () => {
  it("links a GitHub account whose verified email has an account to that account", async () => {
    const nora = await signedIn();
    const noraId = await userIdOf(nora);
    github.set({ user: { ...LARS, email: NORA.email }, emails: [{ email: NORA.email, primary: true, verified: true }] });

    const elsewhere = browser();
    const res = await signInWithGitHub(elsewhere);

    expect(res.headers.get("location")).toBe("/settings/profile");
    expect(await userIdOf(elsewhere)).toBe(noraId);
    expect((await me(nora)).body.signInMethods).toEqual(["password", "github"]);
  });

  it("doesn't link on an email GitHub hasn't verified, and makes no account", async () => {
    const nora = await signedIn();
    github.set({ user: { ...LARS, email: NORA.email }, emails: [{ email: NORA.email, primary: true, verified: false }] });

    const elsewhere = browser();
    const res = await signInWithGitHub(elsewhere);

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("error=account_not_linked");
    expect(await userIdOf(elsewhere)).toBeNull();
    expect((await me(nora)).body.signInMethods).toEqual(["password"]);
  });

  it("links onto an email account that never verified its email, taking away its password (#360)", async () => {
    await migrateAuthDatabase();
    const kari = emailBrowser({ account: { email: "lars@github.test", password: testPassword(), name: "Kari" } });
    const signUp = await kari.signUp();
    expect(signUp.status).toBe(200);

    const lars = browser();
    await signInWithGitHub(lars);

    expect(await userIdOf(lars)).toBe(signUp.body.user.id);
    expect((await me(lars)).body.signInMethods).toEqual(["github"]);
    const refused = await kari.signIn<ErrorBody>();
    expect(refused.status).toBe(401);
    expect(refused.body.code).toBe("INVALID_EMAIL_OR_PASSWORD");
  });
});

describe("connecting GitHub in Settings", () => {
  it("connects a GitHub account with another email to the signed-in account", async () => {
    const nora = await signedIn();
    const noraId = await userIdOf(nora);

    const res = await connectGitHub(nora);

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/settings/profile");
    expect(await userIdOf(nora)).toBe(noraId);
    expect((await me(nora)).body.signInMethods).toEqual(["password", "github"]);
    // Signing in with that GitHub account now signs in to Nora's.
    const elsewhere = browser();
    await signInWithGitHub(elsewhere);
    expect(await userIdOf(elsewhere)).toBe(noraId);
  });

  it("needs a session", async () => {
    const { res, authorize } = await startGitHub(browser(), { link: true });
    expect(res.status).toBe(401);
    expect(authorize).toBeNull();
  });

  it("refuses a GitHub account that already belongs to someone else", async () => {
    await signInWithGitHub(browser());
    const nora = await signedIn();

    const res = await connectGitHub(nora);

    expect(res.headers.get("location")).toContain("error=");
    expect((await me(nora)).body.signInMethods).toEqual(["password"]);
  });
});

describe("availability", () => {
  const starts = [
    ["POST", "/backend/auth/sign-in/social"],
    ["POST", "/backend/auth/link-social"],
    ["GET", "/backend/auth/callback/github?code=c&state=s"],
  ] as const;
  const send = (method: "GET" | "POST", path: string) => browser().send(method, path, method === "POST" ? { provider: "github", callbackURL: "/" } : undefined);

  it.each(starts)("%s %s doesn't exist while the accounts toggle is off", async (method, path) => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();
    const res = await send(method, path);
    expect(res.status).toBe(404);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it.each(["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"])("answers 404 without %s", async (missing) => {
    vi.stubEnv(missing, "");
    for (const [method, path] of starts) {
      const res = await send(method, path);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("set-cookie"), path).toBeNull();
    }
  });

  it("is off on preview deploys, whose URLs change, even if the variables are set", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect((await send("POST", "/backend/auth/sign-in/social")).status).toBe(404);
    expect((await anonymous.get("/backend/auth/status")).body).toEqual({ enabled: true, methods: ["password"] });
  });

  it("lists GitHub as a sign-in method only when it's configured", async () => {
    expect((await anonymous.get("/backend/auth/status")).body).toEqual({ enabled: true, methods: ["password", "github"] });
    vi.stubEnv("GITHUB_CLIENT_SECRET", "");
    expect((await anonymous.get("/backend/auth/status")).body).toEqual({ enabled: true, methods: ["password"] });
  });

  it("leaves the status exactly as before while the accounts toggle is off", async () => {
    vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
    resetFeatureToggleCache();
    expect((await anonymous.get("/backend/auth/status")).body).toEqual({ enabled: true });
  });

  it("no longer has the hand-written GitHub routes", async () => {
    const nora = await signedIn();
    expect((await nora.get("/backend/auth/github/start")).status).toBe(404);
    expect((await nora.get("/backend/auth/github/callback?code=c&state=s")).status).toBe(404);
  });
});

describe("site admins", () => {
  it("makes the account with the GitHub id PONGHUB_SITE_ADMINS lists a site admin", async () => {
    vi.stubEnv("PONGHUB_SITE_ADMINS", `github:${LARS.id}`);
    const lars = browser();
    await signInWithGitHub(lars);

    expect((await lars.session()).body.user).toMatchObject({ name: LARS.name, siteAdmin: true });
    expect((await lars.get<{ siteAdmins?: unknown[] }>("/backend/admin/site-admins")).body.siteAdmins).toEqual([
      { userId: await userIdOf(lars), name: LARS.name, email: "lars@github.test", fromEnv: true },
    ]);
  });

  it("recognises one that connected GitHub to an email account", async () => {
    vi.stubEnv("PONGHUB_SITE_ADMINS", `github:${LARS.id}`);
    const nora = await signedIn();
    expect((await nora.session()).body.user).toMatchObject({ siteAdmin: false });

    await connectGitHub(nora);
    expect((await nora.session()).body.user).toMatchObject({ name: NORA.name, siteAdmin: true });
  });

  it("doesn't for another GitHub id", async () => {
    vi.stubEnv("PONGHUB_SITE_ADMINS", `github:${LARS.id + 1}`);
    const lars = browser();
    await signInWithGitHub(lars);

    expect((await lars.session()).body.user).toMatchObject({ siteAdmin: false });
  });
});
