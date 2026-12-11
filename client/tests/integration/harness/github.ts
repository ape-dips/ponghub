// A fake GitHub for the sign-in routes (#268): answers the token exchange and
// GET /user, records what the app sent, and refuses any other URL so a test
// never reaches the real network. Plus a helper that walks a browser through
// start → GitHub → callback.
import { vi } from "vitest";
import type { browser as makeBrowser } from "./accounts";

export const GITHUB_CLIENT_ID = "gh-client-id";
export const GITHUB_CLIENT_SECRET = "gh-client-secret";

export type GitHubProfile = { id: number; login: string; name?: string | null; email?: string | null };

export const MICHAEL: GitHubProfile = { id: 4242, login: "mscott", name: "Michael Scott", email: null };

type Options = {
  user?: GitHubProfile;
  /** Body of the token endpoint's answer when it refuses the code. */
  tokenError?: Record<string, string>;
  tokenStatus?: number;
  userStatus?: number;
};

export function fakeGitHub(initial: Options = {}) {
  let options: Options = { user: MICHAEL, ...initial };
  const tokenRequests: URLSearchParams[] = [];
  const userRequests: Headers[] = [];

  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.href === "https://github.com/login/oauth/access_token" && init?.method === "POST") {
      tokenRequests.push(new URLSearchParams(String(init.body)));
      if (options.tokenStatus) return new Response("boom", { status: options.tokenStatus });
      if (options.tokenError) return Response.json(options.tokenError);
      return Response.json({ access_token: `gho_${options.user!.id}`, token_type: "bearer", scope: "" });
    }
    if (url.href === "https://api.github.com/user") {
      userRequests.push(new Headers(init?.headers));
      if (options.userStatus) return Response.json({ message: "Bad credentials" }, { status: options.userStatus });
      return Response.json({ ...options.user, avatar_url: "https://avatars.test/1" });
    }
    throw new Error(`Unexpected fetch in a test: ${url.href}`);
  });

  return {
    tokenRequests,
    userRequests,
    /** Changes what GitHub answers from now on (another user, an error). */
    set(next: Options) {
      options = { user: MICHAEL, ...next };
    },
    restore: () => spy.mockRestore(),
  };
}

export function configureGitHub() {
  vi.stubEnv("GITHUB_CLIENT_ID", GITHUB_CLIENT_ID);
  vi.stubEnv("GITHUB_CLIENT_SECRET", GITHUB_CLIENT_SECRET);
}

type Browser = ReturnType<typeof makeBrowser>;

/** Starts GitHub sign-in and returns where it sent the browser. */
export async function startGitHub(b: Browser, query = "") {
  const res = await b.get(`/backend/auth/github/start${query}`);
  const location = res.headers.get("location");
  return { res, authorize: location ? new URL(location) : null };
}

/** The whole round trip: start, GitHub approves, the callback with the same state. */
export async function signInWithGitHub(b: Browser, query = "") {
  const { authorize } = await startGitHub(b, query);
  if (!authorize) throw new Error("start didn't redirect");
  const state = authorize.searchParams.get("state")!;
  return b.get(`/backend/auth/github/callback?code=the-code&state=${encodeURIComponent(state)}`);
}
