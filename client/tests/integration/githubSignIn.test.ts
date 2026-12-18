import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anonymous } from "./harness/api";
import { APP_ORIGIN, NORA, browser } from "./harness/accounts";
import { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, LARS, configureGitHub, fakeGitHub, signInWithGitHub, startGitHub } from "./harness/github";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Connecting GitHub to the signed-in account (#268): start → github.com →
// callback, with state and PKCE in a signed cookie. GitHub accounts are found by
// their numeric id, never by email. Signing in with GitHub went with the
// hand-written sessions (#356) and comes back with Better Auth (#359).

const CALLBACK = `${APP_ORIGIN}/backend/auth/github/callback`;
let github: ReturnType<typeof fakeGitHub>;

beforeEach(() => {
  configureGitHub();
  github = fakeGitHub();
});

afterEach(() => github.restore());

type Browser = ReturnType<typeof browser>;
const callback = (b: Browser, query: string) => b.get(`/backend/auth/github/callback${query}`);

/**
 * A browser signed in to an email account (Nora unless told otherwise). On
 * another `origin`, with the session cookie Better Auth set on the app's own.
 */
async function signedIn(account: { email?: string; name?: string } = {}, origin?: string): Promise<Browser> {
  const who = browser();
  const res = await who.signUp(account);
  if (!res.body.user) throw new Error(`sign-up: ${res.status} ${JSON.stringify(res.body)}`);
  if (!origin) return who;
  const elsewhere = browser({ origin });
  const [name, ...value] = who.cookie!.split("=");
  elsewhere.setCookie(name, value.join("="));
  return elsewhere;
}

describe("start", () => {
  it("sends the browser to GitHub with the client id, callback, state and an S256 PKCE challenge", async () => {
    const { res, authorize } = await startGitHub(await signedIn());

    expect(res.status).toBe(302);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(authorize!.origin + authorize!.pathname).toBe("https://github.com/login/oauth/authorize");
    const params = authorize!.searchParams;
    expect(params.get("client_id")).toBe(GITHUB_CLIENT_ID);
    expect(params.get("redirect_uri")).toBe(CALLBACK);
    expect(params.get("state")).toMatch(/^[\w-]{43}$/);
    expect(params.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    expect(params.get("code_challenge_method")).toBe("S256");
    expect(params.get("scope")).toBe("");
    expect(params.has("client_secret")).toBe(false);
  });

  it("keeps state and verifier in a signed, HttpOnly, SameSite=Lax cookie for 10 minutes", async () => {
    const { res } = await startGitHub(await signedIn());
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("ponghub_oauth="))!;

    expect(cookie).toMatch(/^ponghub_oauth=[\w-]+\.[\w-]+;/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Max-Age=600");
  });

  it("uses a Secure __Host- cookie over HTTPS", async () => {
    const { res } = await startGitHub(await signedIn({}, "https://ponghub.test"));
    const cookie = res.headers.getSetCookie().join("\n");
    expect(cookie).toMatch(/^__Host-ponghub_oauth=.*Secure/m);
  });

  it("makes a fresh state and challenge every time", async () => {
    const nora = await signedIn();
    const first = await startGitHub(nora);
    const second = await startGitHub(nora);
    expect(first.authorize!.searchParams.get("state")).not.toBe(second.authorize!.searchParams.get("state"));
    expect(first.authorize!.searchParams.get("code_challenge")).not.toBe(second.authorize!.searchParams.get("code_challenge"));
  });

  it("needs a session: GitHub only connects to an account", async () => {
    const res = await browser().get("/backend/auth/github/start");
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Sign in to link a GitHub account" });
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

describe("callback", () => {
  it("connects the GitHub account to the signed-in account and goes back", async () => {
    const nora = await signedIn();
    const { body: before } = await nora.session();
    const res = await signInWithGitHub(nora, "?returnTo=/tournament?id=3");

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${APP_ORIGIN}/tournament?id=3`);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(nora.oauthCookie).toBeNull();
    expect((await nora.session()).body).toEqual(before);
    expect((await nora.get("/backend/auth/me")).body).toMatchObject({ signInMethods: ["password", "github"], github: { login: LARS.login } });
  });

  it("exchanges the code with the client secret, the callback and the PKCE verifier", async () => {
    const nora = await signedIn();
    const { authorize } = await startGitHub(nora);
    const state = authorize!.searchParams.get("state")!;
    await callback(nora, `?code=the-code&state=${state}`);

    expect(github.tokenRequests).toHaveLength(1);
    const sent = github.tokenRequests[0];
    expect(sent.get("client_id")).toBe(GITHUB_CLIENT_ID);
    expect(sent.get("client_secret")).toBe(GITHUB_CLIENT_SECRET);
    expect(sent.get("code")).toBe("the-code");
    expect(sent.get("redirect_uri")).toBe(CALLBACK);
    const challenge = crypto.createHash("sha256").update(sent.get("code_verifier")!).digest("base64url");
    expect(challenge).toBe(authorize!.searchParams.get("code_challenge"));
    expect(github.userRequests[0].get("authorization")).toBe("Bearer gho_4242");
  });

  it.each([
    ["no state", "?code=the-code"],
    ["another state", "?code=the-code&state=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"],
    ["an empty state", "?code=the-code&state="],
  ])("refuses %s with 400 and connects nothing", async (_case, query) => {
    const nora = await signedIn();
    await startGitHub(nora);
    const res = await callback(nora, query);

    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(github.tokenRequests).toHaveLength(0);
  });

  it("refuses a callback without the state cookie, as when another site sends the browser there", async () => {
    const attacker = await signedIn({ email: "ola@nordlys.test", name: "Ola" });
    const { authorize } = await startGitHub(attacker);
    const victim = await signedIn();
    const res = await callback(victim, `?code=the-code&state=${authorize!.searchParams.get("state")}`);

    expect(res.status).toBe(400);
    expect(github.tokenRequests).toHaveLength(0);
  });

  it("refuses a forged or expired state cookie", async () => {
    const nora = await signedIn();
    const { authorize } = await startGitHub(nora);
    const state = authorize!.searchParams.get("state")!;
    const [payload] = nora.oauthCookie!.split("=")[1].split(".");
    nora.setCookie("ponghub_oauth", `${payload}.forged`);
    expect((await callback(nora, `?code=c&state=${state}`)).status).toBe(400);

    const started = await startGitHub(nora);
    vi.useFakeTimers({ now: new Date(Date.now() + 601_000), toFake: ["Date"] });
    const res = await callback(nora, `?code=c&state=${started.authorize!.searchParams.get("state")}`);
    expect(res.status).toBe(400);
    expect(github.tokenRequests).toHaveLength(0);
  });

  it("never accepts the session cookie as the state cookie", async () => {
    const nora = await signedIn();
    const session = nora.cookie!.split("=")[1];
    const { authorize } = await startGitHub(nora);
    nora.setCookie("ponghub_oauth", session);
    const res = await callback(nora, `?code=c&state=${authorize!.searchParams.get("state")}`);
    expect(res.status).toBe(400);
  });

  it("can't be replayed: the state cookie is cleared after one use", async () => {
    const nora = await signedIn();
    const { authorize } = await startGitHub(nora);
    const state = authorize!.searchParams.get("state")!;
    github.set({ tokenError: { error: "bad_verification_code", error_description: "The code passed is incorrect or expired." } });
    await callback(nora, `?code=c&state=${state}`);
    expect(nora.oauthCookie).toBeNull();

    github.set({});
    expect((await callback(nora, `?code=c&state=${state}`)).status).toBe(400);
  });

  it.each([
    ["refuses the code", { tokenError: { error: "bad_verification_code", error_description: "The code passed is incorrect or expired." } }],
    ["fails the token exchange", { tokenStatus: 500 }],
    ["refuses the token when reading the user", { userStatus: 401 }],
  ])("connects nothing when GitHub %s", async (_case, options) => {
    github.set(options);
    const nora = await signedIn();
    const res = await signInWithGitHub(nora);

    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: "GitHub sign-in didn't work. Try again." });
    expect(nora.oauthCookie).toBeNull();
    expect((await nora.get("/backend/auth/me")).body).toMatchObject({ signInMethods: ["password"], github: null });
  });

  it("connects nothing when the visitor cancels on GitHub", async () => {
    const nora = await signedIn();
    const { authorize } = await startGitHub(nora);
    const res = await callback(nora, `?error=access_denied&state=${authorize!.searchParams.get("state")}`);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "GitHub sign-in was cancelled" });
    expect(github.tokenRequests).toHaveLength(0);
  });

  it("refuses a GitHub account that already belongs to someone else", async () => {
    const ola = await signedIn({ email: "ola@nordlys.test", name: "Ola" });
    expect((await signInWithGitHub(ola)).status).toBe(302);

    const nora = await signedIn();
    const res = await signInWithGitHub(nora);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "That GitHub account belongs to another PongHub account" });
  });

  it("refuses when the session ended between start and callback", async () => {
    const nora = await signedIn();
    const { authorize } = await startGitHub(nora);
    await nora.signOut();
    const res = await callback(nora, `?code=c&state=${authorize!.searchParams.get("state")}`);

    expect(res.status).toBe(401);
  });

  it("refuses when another account signed in between start and callback", async () => {
    const nora = await signedIn();
    const { authorize } = await startGitHub(nora);
    await nora.signOut();
    await nora.signUp({ email: "ola@nordlys.test", name: "Ola" });
    const res = await callback(nora, `?code=c&state=${authorize!.searchParams.get("state")}`);

    expect(res.status).toBe(401);
    expect((await nora.get("/backend/auth/me")).body).toMatchObject({ signInMethods: ["password"], github: null });
  });
});

describe("returnTo", () => {
  it.each([
    ["/players", "/players"],
    ["/history?season=2#top", "/history?season=2#top"],
    ["//evil.test/path", "/"],
    ["/\\evil.test", "/"],
    ["/\r\nSet-Cookie: x=1", "/"],
    ["https://evil.test", "/"],
    ["javascript:alert(1)", "/"],
    ["players", "/"],
    ["", "/"],
    [null, "/"],
  ])("returnTo %j goes back to %j", async (returnTo, expected) => {
    const nora = await signedIn();
    const query = returnTo === null ? "" : `?returnTo=${encodeURIComponent(returnTo)}`;
    const res = await signInWithGitHub(nora, query);
    expect(res.headers.get("location")).toBe(`${APP_ORIGIN}${expected}`);
  });
});

describe("availability", () => {
  it.each(["/backend/auth/github/start", "/backend/auth/github/callback?code=c&state=s"])(
    "%s doesn't exist while the accounts toggle is off",
    async (path) => {
      vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "");
      resetFeatureToggleCache();
      const res = await browser().get(path);
      expect(res.status).toBe(404);
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    },
  );

  it.each([
    ["GITHUB_CLIENT_ID", "/backend/auth/github/start"],
    ["GITHUB_CLIENT_SECRET", "/backend/auth/github/start"],
    ["GITHUB_CLIENT_ID", "/backend/auth/github/callback?code=c&state=s"],
  ])("answers 404 without %s (%s)", async (missing, path) => {
    vi.stubEnv(missing, "");
    const res = await browser().get(path);
    expect(res.status).toBe(404);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("is off on preview deploys, whose URLs change, even if the variables are set", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect((await browser().get("/backend/auth/github/start")).status).toBe(404);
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
});

describe("site admins", () => {
  it("makes an account a site admin once it has connected the GitHub id PONGHUB_SITE_ADMINS lists", async () => {
    vi.stubEnv("PONGHUB_SITE_ADMINS", `github:${LARS.id}`);
    const nora = await signedIn();
    expect((await nora.session()).body).toMatchObject({ user: { siteAdmin: false } });

    await signInWithGitHub(nora);
    expect((await nora.session()).body).toMatchObject({ user: { name: NORA.name, siteAdmin: true } });
  });

  it("doesn't for another GitHub id", async () => {
    vi.stubEnv("PONGHUB_SITE_ADMINS", `github:${LARS.id + 1}`);
    const nora = await signedIn();
    await signInWithGitHub(nora);

    expect((await nora.session()).body).toMatchObject({ user: { siteAdmin: false } });
  });
});
