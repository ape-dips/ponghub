// A fake Google and Microsoft for signing in with them through Better Auth (#360),
// like harness/github.ts for GitHub: answers each token endpoint with an ID token
// for the account the test picked, records what the app sent, and refuses any
// other URL so a test never reaches the real network. Both providers read the
// user from the ID token of the code exchange, which Better Auth takes as it is
// (it came straight from the provider), so the token here is unsigned. Plus
// helpers that walk a browser through Better Auth's start → the provider → its
// callback, over HTTP like the rest of the harness.
import { vi } from "vitest";
import { answerPwnedPasswords } from "./pwnedPasswords";
import type { browser as makeBrowser } from "./accounts";

export type OidcProvider = "google" | "microsoft";

// The same values vitest.config.ts gives the integration project, so Better Auth
// registers both providers when the app's instance is built.
export const CLIENT_IDS: Record<OidcProvider, string> = { google: "google-client-id", microsoft: "microsoft-client-id" };
const CLIENT_SECRETS: Record<OidcProvider, string> = { google: "google-client-secret", microsoft: "microsoft-client-secret" };
const ENV: Record<OidcProvider, string> = { google: "GOOGLE", microsoft: "MICROSOFT" };

export const TOKEN_URLS: Record<OidcProvider, string> = {
  google: "https://oauth2.googleapis.com/token",
  microsoft: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
};

/** Who the provider says signed in. `emailVerified` is what its token claims. */
export type OidcAccount = { id: string; name: string; email: string; emailVerified: boolean };

export const INGRID: OidcAccount = { id: "google-sub-1", name: "Ingrid Berg", email: "ingrid@gmail.test", emailVerified: true };
export const ODD: OidcAccount = { id: "ms-oid-1", name: "Odd Lie", email: "odd@outlook.test", emailVerified: true };

/** A personal Microsoft account's tenant id, the same for every one of them. */
const MICROSOFT_CONSUMERS = "9188040d-6c67-4c5b-b112-36a304b66dad";

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const unsigned = (claims: Record<string, unknown>) => `${base64url({ alg: "none", typ: "JWT" })}.${base64url(claims)}.`;

/** The claims each provider puts in its ID token, where Better Auth's provider reads them. */
function idTokenClaims(provider: OidcProvider, who: OidcAccount): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  const common = { aud: CLIENT_IDS[provider], iat: now, exp: now + 3600, name: who.name, email: who.email };
  if (provider === "google") return { ...common, iss: "https://accounts.google.com", sub: who.id, email_verified: who.emailVerified };
  // Microsoft: the account is `oid`. A verified address is listed in verified_primary_email,
  // which Better Auth's provider would count as verified if we let it.
  return {
    ...common,
    iss: `https://login.microsoftonline.com/${MICROSOFT_CONSUMERS}/v2.0`,
    tid: MICROSOFT_CONSUMERS,
    oid: who.id,
    sub: `pairwise-${who.id}`,
    ...(who.emailVerified ? { email_verified: true, verified_primary_email: [who.email] } : {}),
  };
}

const urlOf = (input: Parameters<typeof fetch>[0]) => new URL(input instanceof Request ? input.url : String(input));

export type TokenRequest = { provider: OidcProvider; body: URLSearchParams; authorization: string | null };

export function fakeOidc(initial: Partial<Record<OidcProvider, OidcAccount>> = {}) {
  let accounts: Record<OidcProvider, OidcAccount> = { google: INGRID, microsoft: ODD, ...initial };
  const tokenRequests: TokenRequest[] = [];

  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const pwned = answerPwnedPasswords(input, init);
    if (pwned) return pwned;
    const url = urlOf(input);
    const provider = (Object.keys(TOKEN_URLS) as OidcProvider[]).find((p) => TOKEN_URLS[p] === url.href);
    if (provider && init?.method === "POST") {
      const headers = new Headers(init.headers);
      tokenRequests.push({ provider, body: new URLSearchParams(String(init.body)), authorization: headers.get("authorization") });
      const who = accounts[provider];
      return Response.json({ access_token: `at-${who.id}`, token_type: "Bearer", expires_in: 3600, id_token: unsigned(idTokenClaims(provider, who)) });
    }
    throw new Error(`Unexpected fetch in a test: ${url.href}`);
  });

  return {
    tokenRequests,
    /** Changes who a provider answers as from now on. */
    set(next: Partial<Record<OidcProvider, OidcAccount>>) {
      accounts = { ...accounts, ...next };
    },
    restore: () => spy.mockRestore(),
  };
}

/** The provider is on: both variables set (setup.ts clears them before every test). */
export function configureOidc(...providers: OidcProvider[]) {
  for (const provider of providers) {
    vi.stubEnv(`${ENV[provider]}_CLIENT_ID`, CLIENT_IDS[provider]);
    vi.stubEnv(`${ENV[provider]}_CLIENT_SECRET`, CLIENT_SECRETS[provider]);
  }
}

type Browser = ReturnType<typeof makeBrowser>;
type StartBody = { url?: string; redirect?: boolean; code?: string; message?: string };

/** Starts signing in as the dialog does (`signIn.social`), or connecting as Settings does (`linkSocial`). */
export async function startWith(provider: OidcProvider, b: Browser, { link = false, callbackURL = "/settings/profile" } = {}) {
  const path = link ? "/backend/auth/link-social" : "/backend/auth/sign-in/social";
  const res = await b.post<StartBody>(path, { provider, callbackURL });
  return { res, authorize: res.body?.url ? new URL(res.body.url) : null };
}

/** The provider sends the browser back to Better Auth's callback with a code and the state it was given. */
export function returnFrom(provider: OidcProvider, b: Browser, authorize: URL, code = "the-code") {
  const state = authorize.searchParams.get("state") ?? "";
  return b.get<unknown>(`/backend/auth/callback/${provider}?code=${code}&state=${encodeURIComponent(state)}`);
}

/** The whole round trip: start, the provider approves, the callback. The answer is the callback's redirect. */
export async function signInWith(provider: OidcProvider, b: Browser, options: { link?: boolean; callbackURL?: string } = {}) {
  const { res, authorize } = await startWith(provider, b, options);
  if (!authorize) throw new Error(`${provider} sign-in didn't start: ${res.status} ${JSON.stringify(res.body)}`);
  return returnFrom(provider, b, authorize);
}
