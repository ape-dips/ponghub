import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { anonymous } from "./harness/api";
import { APP_ORIGIN, browser } from "./harness/accounts";
import { migrateAuthDatabase } from "./harness/authDatabase";
import { emailBrowser, type ErrorBody, type SessionBody } from "./harness/betterAuth";
import { testPassword } from "../fixtures/passwords";
import { CLIENT_IDS, INGRID, ODD, TOKEN_URLS, configureOidc, fakeOidc, signInWith, startWith, type OidcProvider } from "./harness/oidc";

// Sign in with Google and Microsoft through Better Auth (#360), with #364's
// linking rules: a sign-in whose email has an account links to it only when
// the provider verified the email, Google and GitHub yes, Microsoft never (its
// email claim is never verified by Microsoft). Linking onto an account whose own
// email was never verified takes away every way it signed in before and ends its
// sessions: whoever made it never proved the email was theirs.

let oidc: ReturnType<typeof fakeOidc>;

beforeAll(migrateAuthDatabase);
beforeEach(() => {
  configureOidc("google", "microsoft");
  oidc = fakeOidc();
});
afterEach(() => oidc.restore());

type Browser = ReturnType<typeof browser>;
type Me = { signInMethods?: string[] };
const me = (b: Browser) => b.get<Me>("/backend/auth/me");
const betterAuthSession = (b: Browser) => b.get<SessionBody>("/backend/auth/get-session");
const userIdOf = async (b: Browser) => (await betterAuthSession(b)).body?.user.id ?? null;

/** A browser signed in to a verified email account with `email`. */
async function verifiedAccount(email: string): Promise<Browser> {
  const who = browser();
  const res = await who.signUp({ email, name: "Kari" });
  if (!res.body.user) throw new Error(`sign-up: ${res.status} ${JSON.stringify(res.body)}`);
  return who;
}

/** An email-and-password account that never opened its verification link. */
async function unverifiedAccount(email: string) {
  const kari = emailBrowser({ account: { email, password: testPassword(), name: "Kari" } });
  const res = await kari.signUp();
  if (res.status !== 200) throw new Error(`sign-up: ${res.status} ${JSON.stringify(res.body)}`);
  return { kari, id: res.body.user.id };
}

describe.each(["google", "microsoft"] as const)("signing up with %s", (provider: OidcProvider) => {
  const who = provider === "google" ? INGRID : ODD;

  it("makes a new account from the profile and signs the browser in", async () => {
    const b = browser();
    const res = await signInWith(provider, b, { callbackURL: "/players" });

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/players");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect((await b.session()).body.user).toMatchObject({ name: who.name, email: who.email, siteAdmin: false, memberships: [] });
    expect((await me(b)).body.signInMethods).toEqual([provider]);
  });

  it("signs the same account in to the same PongHub account next time", async () => {
    const first = browser();
    await signInWith(provider, first);
    const again = browser();
    await signInWith(provider, again);

    expect(await userIdOf(again)).toBe(await userIdOf(first));
  });

  it("sends the client id, Better Auth's callback, a state and an S256 PKCE challenge, and exchanges the code", async () => {
    const b = browser();
    const { authorize } = await startWith(provider, b);
    const params = authorize!.searchParams;

    expect(params.get("client_id")).toBe(CLIENT_IDS[provider]);
    expect(params.get("redirect_uri")).toBe(`${APP_ORIGIN}/backend/auth/callback/${provider}`);
    expect(params.get("state")).toBeTruthy();
    expect(params.get("code_challenge_method")).toBe("S256");
    expect(params.has("client_secret")).toBe(false);

    await signInWith(provider, b);
    expect(oidc.tokenRequests.map((r) => r.provider)).toEqual([provider]);
    expect(oidc.tokenRequests[0].body.get("code")).toBe("the-code");
  });
});

it("asks Microsoft's common endpoint, so personal and work accounts both sign in", async () => {
  const { authorize } = await startWith("microsoft", browser());
  expect(authorize!.origin + authorize!.pathname).toBe("https://login.microsoftonline.com/common/oauth2/v2.0/authorize");
  expect(TOKEN_URLS.microsoft).toContain("/common/");
});

describe("guard (a): Microsoft never links by email (#364)", () => {
  it("answers account_not_linked for an email that has an account, however verified Microsoft says it is, and makes no account", async () => {
    const kari = await verifiedAccount("kari@outlook.test");
    oidc.set({ microsoft: { ...ODD, email: "kari@outlook.test", emailVerified: true } });

    const elsewhere = browser();
    const res = await signInWith("microsoft", elsewhere);

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("error=account_not_linked");
    expect(await userIdOf(elsewhere)).toBeNull();
    expect((await me(kari)).body.signInMethods).toEqual(["password"]);
    // No account row for that Microsoft account: it still isn't anyone's.
    const again = browser();
    expect((await signInWith("microsoft", again)).headers.get("location")).toContain("error=account_not_linked");
  });

  it("keeps the account's password and email as they were", async () => {
    const { kari, id } = await unverifiedAccount("kari@outlook.test");
    oidc.set({ microsoft: { ...ODD, email: "kari@outlook.test", emailVerified: true } });

    expect((await signInWith("microsoft", browser())).headers.get("location")).toContain("error=account_not_linked");
    // Still the password it was: refused for the unverified email, not as a wrong password.
    expect((await kari.signIn<ErrorBody>()).body.code).toBe("EMAIL_NOT_VERIFIED");
    expect((await kari.session()).body).toBeNull();
    expect(id).toEqual(expect.any(String));
  });
});

describe("guard (b): linking onto an account whose email was never verified (#364)", () => {
  it("Google links to it, takes away its password, and the email is verified", async () => {
    const { kari, id } = await unverifiedAccount(INGRID.email);

    const ingrid = browser();
    const res = await signInWith("google", ingrid);

    expect(res.headers.get("location")).toBe("/settings/profile");
    expect(await userIdOf(ingrid)).toBe(id);
    expect((await me(ingrid)).body.signInMethods).toEqual(["google"]);
    expect((await betterAuthSession(ingrid)).body?.user.emailVerified).toBe(true);
    const refused = await kari.signIn<ErrorBody>();
    expect(refused.status).toBe(401);
    expect(refused.body.code).toBe("INVALID_EMAIL_OR_PASSWORD");
  });

  it("takes away a Microsoft sign-in made with someone else's email, and ends its sessions", async () => {
    // Microsoft lets a directory's admin give a user any email, so this is anyone's.
    oidc.set({ microsoft: { ...ODD, email: INGRID.email, emailVerified: true } });
    const impostor = browser();
    await signInWith("microsoft", impostor);
    const id = await userIdOf(impostor);
    expect(id).not.toBeNull();

    const ingrid = browser();
    await signInWith("google", ingrid);

    expect(await userIdOf(ingrid)).toBe(id);
    expect((await me(ingrid)).body.signInMethods).toEqual(["google"]);
    expect(await userIdOf(impostor)).toBeNull();
    // That Microsoft account can't sign in to it again: Microsoft never links by email.
    const back = browser();
    expect((await signInWith("microsoft", back)).headers.get("location")).toContain("error=account_not_linked");
  });
});

describe("Google with a verified email", () => {
  it("links to a verified account with that email, which keeps its password and sessions", async () => {
    const kari = await verifiedAccount(INGRID.email);
    const id = await userIdOf(kari);

    const ingrid = browser();
    await signInWith("google", ingrid);

    expect(await userIdOf(ingrid)).toBe(id);
    expect(await userIdOf(kari)).toBe(id);
    expect((await me(kari)).body.signInMethods).toEqual(["password", "google"]);
  });

  it("doesn't link on an email Google hasn't verified, and makes no account", async () => {
    const kari = await verifiedAccount(INGRID.email);
    oidc.set({ google: { ...INGRID, emailVerified: false } });

    const elsewhere = browser();
    const res = await signInWith("google", elsewhere);

    expect(res.headers.get("location")).toContain("error=account_not_linked");
    expect(await userIdOf(elsewhere)).toBeNull();
    expect((await me(kari)).body.signInMethods).toEqual(["password"]);
  });
});

describe("connecting in Settings", () => {
  it("connects Google to a signed-in account whose email was never verified without taking anything away", async () => {
    // A Microsoft account is never verified here; connecting Google is the user's own choice.
    const odd = browser();
    await signInWith("microsoft", odd);
    const id = await userIdOf(odd);

    const res = await signInWith("google", odd, { link: true });

    expect(res.headers.get("location")).toBe("/settings/profile");
    expect(await userIdOf(odd)).toBe(id);
    expect((await me(odd)).body.signInMethods).toEqual(["google", "microsoft"]);
  });
});

describe("availability", () => {
  const send = (provider: OidcProvider, method: "GET" | "POST", path: string) =>
    browser().send(method, path, method === "POST" ? { provider, callbackURL: "/" } : undefined);
  const starts = (provider: OidcProvider) =>
    [
      ["POST", "/backend/auth/sign-in/social"],
      ["POST", "/backend/auth/link-social"],
      ["GET", `/backend/auth/callback/${provider}?code=c&state=s`],
    ] as const;

  it.each([
    ["google", "GOOGLE_CLIENT_ID"],
    ["google", "GOOGLE_CLIENT_SECRET"],
    ["microsoft", "MICROSOFT_CLIENT_ID"],
    ["microsoft", "MICROSOFT_CLIENT_SECRET"],
  ] as const)("%s answers 404 without %s", async (provider, missing) => {
    vi.stubEnv(missing, "");
    for (const [method, path] of starts(provider)) {
      const res = await send(provider, method, path);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("set-cookie"), path).toBeNull();
    }
  });

  it("is off on preview deploys, whose URLs change, even if the variables are set", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect((await send("google", "POST", "/backend/auth/sign-in/social")).status).toBe(404);
    expect((await send("microsoft", "POST", "/backend/auth/sign-in/social")).status).toBe(404);
    expect((await anonymous.get("/backend/auth/status")).body).toEqual({ enabled: true, methods: ["password"] });
  });

  it("lists each provider as a sign-in method only when it's configured, Google, Microsoft, GitHub", async () => {
    expect((await anonymous.get("/backend/auth/status")).body).toEqual({ enabled: true, methods: ["password", "google", "microsoft"] });
    vi.stubEnv("GITHUB_CLIENT_ID", "gh-client-id");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "gh-client-secret");
    expect((await anonymous.get("/backend/auth/status")).body).toEqual({ enabled: true, methods: ["password", "google", "microsoft", "github"] });
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    expect((await anonymous.get("/backend/auth/status")).body).toEqual({ enabled: true, methods: ["password", "microsoft", "github"] });
  });
});
