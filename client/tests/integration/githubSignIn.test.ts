import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anonymous } from "./harness/api";
import { PAM, browser } from "./harness/accounts";
import { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, MICHAEL, configureGitHub, fakeGitHub, signInWithGitHub, startGitHub } from "./harness/github";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

// Sign in with GitHub (#268): start → github.com → callback, with state and PKCE
// in a signed cookie. Accounts are found by GitHub's numeric id, never by email.

const CALLBACK = "http://localhost/backend/auth/github/callback";
let github: ReturnType<typeof fakeGitHub>;

beforeEach(() => {
  configureGitHub();
  github = fakeGitHub();
});

afterEach(() => github.restore());

const callback = (b: ReturnType<typeof browser>, query: string) => b.get(`/backend/auth/github/callback${query}`);

describe("start", () => {
  it("sends the browser to GitHub with the client id, callback, state and an S256 PKCE challenge", async () => {
    const { res, authorize } = await startGitHub(browser());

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
    const { res } = await startGitHub(browser());
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("ponghub_oauth="))!;

    expect(cookie).toMatch(/^ponghub_oauth=[\w-]+\.[\w-]+;/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Max-Age=600");
  });

  it("uses a Secure __Host- cookie over HTTPS", async () => {
    const { res } = await startGitHub(browser({ origin: "https://ponghub.test" }));
    const cookie = res.headers.getSetCookie().join("\n");
    expect(cookie).toMatch(/^__Host-ponghub_oauth=.*Secure/m);
  });

  it("makes a fresh state and challenge every time", async () => {
    const first = await startGitHub(browser());
    const second = await startGitHub(browser());
    expect(first.authorize!.searchParams.get("state")).not.toBe(second.authorize!.searchParams.get("state"));
    expect(first.authorize!.searchParams.get("code_challenge")).not.toBe(second.authorize!.searchParams.get("code_challenge"));
  });

  it("needs a session to link an account", async () => {
    const res = await browser().get("/backend/auth/github/start?link=1");
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

describe("callback", () => {
  it("creates an account from the GitHub profile, signs the browser in and goes back", async () => {
    const michael = browser();
    const res = await signInWithGitHub(michael, "?returnTo=/tournament?id=3");

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("http://localhost/tournament?id=3");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(michael.cookie).toMatch(/^ponghub_session=/);
    expect(michael.oauthCookie).toBeNull();
    expect((await michael.session()).body).toEqual({
      user: { id: expect.any(String), name: "Michael Scott", email: null, siteAdmin: false, memberships: [] },
    });
  });

  it("exchanges the code with the client secret, the callback and the PKCE verifier", async () => {
    const michael = browser();
    const { authorize } = await startGitHub(michael);
    const state = authorize!.searchParams.get("state")!;
    await callback(michael, `?code=the-code&state=${state}`);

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

  it("names the account after the login when the profile has no name", async () => {
    github.set({ user: { ...MICHAEL, name: null } });
    const michael = browser();
    await signInWithGitHub(michael);
    expect((await michael.session()).body).toMatchObject({ user: { name: "mscott" } });
  });

  it("signs the same GitHub id in to the same account, even after a rename", async () => {
    const laptop = browser();
    await signInWithGitHub(laptop);
    const { body: first } = await laptop.session();

    github.set({ user: { ...MICHAEL, login: "michael-scott-paper" } });
    const phone = browser();
    await signInWithGitHub(phone);
    expect((await phone.session()).body).toEqual(first);

    github.set({ user: { ...MICHAEL, id: 9999 } });
    const other = browser();
    await signInWithGitHub(other);
    expect((await other.session()).body).not.toEqual(first);
  });

  it.each([
    ["no state", "?code=the-code"],
    ["another state", "?code=the-code&state=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"],
    ["an empty state", "?code=the-code&state="],
  ])("refuses %s with 400 and no session", async (_case, query) => {
    const michael = browser();
    await startGitHub(michael);
    const res = await callback(michael, query);

    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(michael.cookie).toBeNull();
    expect(github.tokenRequests).toHaveLength(0);
  });

  it("refuses a callback without the state cookie, as when another site sends the browser there", async () => {
    const attacker = browser();
    const { authorize } = await startGitHub(attacker);
    const victim = browser();
    const res = await callback(victim, `?code=the-code&state=${authorize!.searchParams.get("state")}`);

    expect(res.status).toBe(400);
    expect(victim.cookie).toBeNull();
  });

  it("refuses a forged or expired state cookie", async () => {
    const michael = browser();
    const { authorize } = await startGitHub(michael);
    const state = authorize!.searchParams.get("state")!;
    const [payload] = michael.oauthCookie!.split("=")[1].split(".");
    michael.setCookie("ponghub_oauth", `${payload}.forged`);
    expect((await callback(michael, `?code=c&state=${state}`)).status).toBe(400);

    vi.useFakeTimers({ now: new Date("2026-12-01T12:00:00Z"), toFake: ["Date"] });
    const late = browser();
    const started = await startGitHub(late);
    vi.setSystemTime(new Date("2026-12-01T12:10:01Z"));
    const res = await callback(late, `?code=c&state=${started.authorize!.searchParams.get("state")}`);
    expect(res.status).toBe(400);
    expect(late.cookie).toBeNull();
  });

  it("never accepts a session cookie as the state cookie", async () => {
    const pam = browser();
    await pam.signUp();
    const session = pam.cookie!.split("=")[1];
    const { authorize } = await startGitHub(pam);
    pam.setCookie("ponghub_oauth", session);
    const res = await callback(pam, `?code=c&state=${authorize!.searchParams.get("state")}`);
    expect(res.status).toBe(400);
  });

  it("never accepts the state cookie as a session", async () => {
    const michael = browser();
    await startGitHub(michael);
    michael.setCookie("ponghub_session", michael.oauthCookie!.split("=")[1]);
    expect((await michael.session()).body).toEqual({ user: null });
  });

  it("can't be replayed: the state cookie is cleared after one use", async () => {
    const michael = browser();
    const { authorize } = await startGitHub(michael);
    const state = authorize!.searchParams.get("state")!;
    github.set({ tokenError: { error: "bad_verification_code", error_description: "The code passed is incorrect or expired." } });
    await callback(michael, `?code=c&state=${state}`);
    expect(michael.oauthCookie).toBeNull();

    github.set({});
    expect((await callback(michael, `?code=c&state=${state}`)).status).toBe(400);
  });

  it.each([
    ["refuses the code", { tokenError: { error: "bad_verification_code", error_description: "The code passed is incorrect or expired." } }],
    ["fails the token exchange", { tokenStatus: 500 }],
    ["refuses the token when reading the user", { userStatus: 401 }],
  ])("signs nobody in when GitHub %s", async (_case, options) => {
    github.set(options);
    const michael = browser();
    const res = await signInWithGitHub(michael);

    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: "GitHub sign-in didn't work. Try again." });
    expect(michael.cookie).toBeNull();
    expect(michael.oauthCookie).toBeNull();
  });

  it("signs nobody in when the visitor cancels on GitHub", async () => {
    const michael = browser();
    const { authorize } = await startGitHub(michael);
    const res = await callback(michael, `?error=access_denied&state=${authorize!.searchParams.get("state")}`);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "GitHub sign-in was cancelled" });
    expect(michael.cookie).toBeNull();
    expect(github.tokenRequests).toHaveLength(0);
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
    const michael = browser();
    const query = returnTo === null ? "" : `?returnTo=${encodeURIComponent(returnTo)}`;
    const res = await signInWithGitHub(michael, query);
    expect(res.headers.get("location")).toBe(`http://localhost${expected}`);
  });
});

describe("email accounts", () => {
  it("never signs in to an email account because GitHub reports the same email", async () => {
    const pam = browser();
    await pam.signUp();
    const { body: emailAccount } = await pam.session();

    github.set({ user: { id: 777, login: "pambeesly", name: "Pam Beesly", email: PAM.email } });
    const visitor = browser();
    await signInWithGitHub(visitor);
    const { body } = await visitor.session();

    expect(body).toEqual({ user: { id: expect.any(String), name: "Pam Beesly", email: null, siteAdmin: false, memberships: [] } });
    expect(body).not.toEqual(emailAccount);
    expect((await browser().signIn()).body).toEqual(emailAccount);
  });
});

describe("linking GitHub to a signed-in email account", () => {
  it("attaches the GitHub account, so either way signs in to the same account", async () => {
    const pam = browser();
    await pam.signUp();
    const { body: emailAccount } = await pam.session();

    const res = await signInWithGitHub(pam, "?link=1&returnTo=/players");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("http://localhost/players");
    expect((await pam.session()).body).toEqual(emailAccount);

    const elsewhere = browser();
    await signInWithGitHub(elsewhere);
    expect((await elsewhere.session()).body).toEqual(emailAccount);
    expect((await browser().signIn()).body).toEqual(emailAccount);
  });

  it("refuses a GitHub account that already belongs to someone else", async () => {
    const michael = browser();
    await signInWithGitHub(michael);
    const { body: michaelAccount } = await michael.session();

    const pam = browser();
    await pam.signUp();
    const res = await signInWithGitHub(pam, "?link=1");
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "That GitHub account belongs to another PongHub account" });

    const again = browser();
    await signInWithGitHub(again);
    expect((await again.session()).body).toEqual(michaelAccount);
  });

  it("refuses when the session ended between start and callback", async () => {
    const pam = browser();
    await pam.signUp();
    const { authorize } = await startGitHub(pam, "?link=1");
    await pam.post("/backend/auth/signout?everywhere=1");
    const res = await callback(pam, `?code=c&state=${authorize!.searchParams.get("state")}`);

    expect(res.status).toBe(401);
    expect(pam.cookie).toBeNull();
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
  it("makes a GitHub account a site admin when PONGHUB_SITE_ADMINS lists its numeric id", async () => {
    vi.stubEnv("PONGHUB_SITE_ADMINS", `github:${MICHAEL.id}`);
    const michael = browser();
    await signInWithGitHub(michael);

    expect((await michael.session()).body).toMatchObject({ user: { name: "Michael Scott", siteAdmin: true } });
  });

  it("doesn't for another GitHub id", async () => {
    vi.stubEnv("PONGHUB_SITE_ADMINS", `github:${MICHAEL.id + 1}`);
    const michael = browser();
    await signInWithGitHub(michael);

    expect((await michael.session()).body).toMatchObject({ user: { siteAdmin: false } });
  });
});
