// A fake GitHub for signing in with GitHub through Better Auth (#359): answers the
// token exchange, GET /user and GET /user/emails, records what the app sent, and
// refuses any other URL so a test never reaches the real network. Better Auth's
// GitHub provider calls the global fetch, which this replaces. Plus helpers that
// walk a browser through Better Auth's start (sign-in/social or link-social) →
// GitHub → its callback, over HTTP like the rest of the harness.
import { vi } from "vitest";
import { answerPwnedPasswords } from "./pwnedPasswords";
import type { browser as makeBrowser } from "./accounts";

// The same values vitest.config.ts gives the integration project, so Better Auth
// registers its GitHub provider when the app's instance is built.
export const GITHUB_CLIENT_ID = "gh-client-id";
export const GITHUB_CLIENT_SECRET = "gh-client-secret";

export type GitHubEmail = { email: string; primary: boolean; verified: boolean };
export type GitHubProfile = { id: number; login: string; name?: string | null; email?: string | null };

export const LARS: GitHubProfile = { id: 4242, login: "mscott", name: "Lars Scott", email: null };
export const LARS_EMAILS: GitHubEmail[] = [{ email: "lars@github.test", primary: true, verified: true }];

type Options = {
  user?: GitHubProfile;
  emails?: GitHubEmail[];
  /** Body of the token endpoint's answer when it refuses the code. */
  tokenError?: Record<string, string>;
  /** How GET /user fails after sign-in (#392): an HTTP status, or "hang" for no answer at all. */
  profileFailure?: number | "hang";
};

const urlOf = (input: Parameters<typeof fetch>[0]) => new URL(input instanceof Request ? input.url : String(input));

export function fakeGitHub(initial: Options = {}) {
  let options: Options = { user: LARS, emails: LARS_EMAILS, ...initial };
  const tokenRequests: URLSearchParams[] = [];
  let profileRequests = 0;
  // A fake set up before this one (fakeOidc, for a test with every provider) answers the URLs that aren't GitHub's.
  const earlier = vi.isMockFunction(globalThis.fetch) ? vi.mocked(globalThis.fetch).getMockImplementation() : undefined;

  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const pwned = answerPwnedPasswords(input, init);
    if (pwned) return pwned;
    const url = urlOf(input);
    if (url.href === "https://github.com/login/oauth/access_token" && init?.method === "POST") {
      tokenRequests.push(new URLSearchParams(String(init.body)));
      if (options.tokenError) return Response.json(options.tokenError);
      return Response.json({ access_token: `gho_${options.user!.id}`, token_type: "bearer", scope: "read:user,user:email" });
    }
    if (url.href === "https://api.github.com/user") {
      profileRequests += 1;
      if (options.profileFailure === "hang") return new Promise<Response>(() => {});
      if (options.profileFailure) return Response.json({ message: "Bad credentials" }, { status: options.profileFailure });
      return Response.json({ ...options.user, avatar_url: "https://avatars.test/1" });
    }
    if (url.href === "https://api.github.com/user/emails") return Response.json(options.emails ?? []);
    if (earlier) return earlier(input, init);
    throw new Error(`Unexpected fetch in a test: ${url.href}`);
  });

  return {
    tokenRequests,
    /** How many times the app has asked GET /user. */
    get profileRequests() {
      return profileRequests;
    },
    /** Changes who GitHub answers as from now on. */
    set(next: Options) {
      options = { user: LARS, emails: LARS_EMAILS, ...next };
    },
    restore: () => spy.mockRestore(),
  };
}

/** GitHub sign-in is on: both variables set (setup.ts clears them before every test). */
export function configureGitHub() {
  vi.stubEnv("GITHUB_CLIENT_ID", GITHUB_CLIENT_ID);
  vi.stubEnv("GITHUB_CLIENT_SECRET", GITHUB_CLIENT_SECRET);
}

type Browser = ReturnType<typeof makeBrowser>;
type StartBody = { url?: string; redirect?: boolean; code?: string; message?: string };

type StartOptions = {
  link?: boolean;
  callbackURL?: string;
  /** Where Better Auth sends a new account instead of callbackURL. */
  newUserCallbackURL?: string;
  /** What the dialog sends through the OAuth state: Create account's invite code (#393). */
  additionalData?: Record<string, unknown>;
};

/**
 * Starts GitHub sign-in as the dialog does (`signIn.social`), or connecting GitHub
 * to the signed-in account as Settings does (`linkSocial`), and returns where
 * Better Auth sends the browser.
 */
export async function startGitHub(b: Browser, { link = false, callbackURL = "/settings/profile", ...extra }: StartOptions = {}) {
  const path = link ? "/backend/auth/link-social" : "/backend/auth/sign-in/social";
  const res = await b.post<StartBody>(path, { provider: "github", callbackURL, ...extra });
  return { res, authorize: res.body?.url ? new URL(res.body.url) : null };
}

/** GitHub sends the browser back to Better Auth's callback with a code and the state it was given. */
export function returnFromGitHub(b: Browser, authorize: URL, code = "the-code") {
  const state = authorize.searchParams.get("state") ?? "";
  return b.get<unknown>(`/backend/auth/callback/github?code=${code}&state=${encodeURIComponent(state)}`);
}

/** The whole round trip: start, GitHub approves, the callback. The answer is the callback's redirect. */
export async function signInWithGitHub(b: Browser, options: StartOptions = {}) {
  const { res, authorize } = await startGitHub(b, options);
  if (!authorize) throw new Error(`GitHub sign-in didn't start: ${res.status} ${JSON.stringify(res.body)}`);
  return returnFromGitHub(b, authorize);
}

/** Connects GitHub to the signed-in account (Settings' Connect). */
export const connectGitHub = (b: Browser, callbackURL = "/settings/profile") => signInWithGitHub(b, { link: true, callbackURL });
