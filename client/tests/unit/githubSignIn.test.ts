import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { githubReturn, startGitHub } from "@/components/auth/githubSignIn";

// Signing in with GitHub and connecting it in Settings go through Better Auth's
// client (#359), which answers with GitHub's address. A failure comes back to the
// page it started from, marked, with Better Auth's error code. The flows
// themselves are in tests/integration/githubSignIn.test.ts.

const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

async function sent(n = 0) {
  const [input, init] = fetchMock.mock.calls[n] as [RequestInfo | URL, RequestInit | undefined];
  const request = new Request(input instanceof Request ? input : new URL(String(input), "http://localhost:3000"), init);
  return { path: new URL(request.url).pathname, method: request.method, body: JSON.parse(await request.text()) as unknown };
}

const answers = (body: unknown, status = 200) =>
  fetchMock.mockImplementation(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

describe("startGitHub", () => {
  it("signs in through Better Auth, back to the page, and marks where a failure returns", async () => {
    answers({ url: "https://github.com/login/oauth/authorize?state=s", redirect: true });

    await startGitHub("signin", "/players?season=2");

    expect(await sent()).toEqual({
      path: "/backend/auth/sign-in/social",
      method: "POST",
      body: { provider: "github", callbackURL: "/players?season=2", errorCallbackURL: "/players?season=2&github=signin" },
    });
  });

  it("connects GitHub to the signed-in account", async () => {
    answers({ url: "https://github.com/login/oauth/authorize?state=s", redirect: true });

    await startGitHub("connect", "/settings/profile");

    expect(await sent()).toEqual({
      path: "/backend/auth/link-social",
      method: "POST",
      body: { provider: "github", callbackURL: "/settings/profile", errorCallbackURL: "/settings/profile?github=connect" },
    });
  });

  it("throws when Better Auth refuses to start", async () => {
    answers({ message: "Unauthorized" }, 401);
    await expect(startGitHub("connect", "/settings/profile")).rejects.toThrow("Try again.");
  });
});

describe("githubReturn", () => {
  it("reads a failed sign-in and gives the address without the marks", () => {
    expect(githubReturn("http://localhost:3000/players?season=2&github=signin&error=account_not_linked")).toEqual({
      title: "Could not sign in with GitHub",
      reason: "Verify your email on GitHub, or sign in with your email and password and connect GitHub in Settings.",
      href: "/players?season=2",
    });
  });

  it("reads a failed connect", () => {
    expect(
      githubReturn("http://localhost:3000/settings/profile?github=connect&error=account_already_linked_to_different_user"),
    ).toEqual({
      title: "Could not connect GitHub",
      reason: "That GitHub account is connected to another PongHub account.",
      href: "/settings/profile",
    });
  });

  it.each(["email_not_found", "email_not_verified"])("asks for a verified email on GitHub (%s)", (code) => {
    expect(githubReturn(`http://localhost:3000/?github=signin&error=${code}`)?.reason).toBe(
      "Your GitHub account needs a verified email.",
    );
  });

  it("says to try again for any other error", () => {
    expect(githubReturn("http://localhost:3000/?github=signin&error=please_restart_the_process")).toEqual({
      title: "Could not sign in with GitHub",
      reason: "Try again.",
      href: "/",
    });
  });

  it.each([
    "http://localhost:3000/players",
    "http://localhost:3000/players?error=account_not_linked",
    "http://localhost:3000/players?github=signin",
    "http://localhost:3000/players?github=other&error=account_not_linked",
  ])("ignores an address GitHub didn't send back with an error: %s", (href) => {
    expect(githubReturn(href)).toBeNull();
  });
});
