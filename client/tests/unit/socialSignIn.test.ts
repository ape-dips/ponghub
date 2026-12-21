import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { socialReturn, startGitHub, startSocial } from "@/components/auth/socialSignIn";

// Signing in with Google, Microsoft (#360) and GitHub, and connecting GitHub in
// Settings, go through Better Auth's client (#359), which answers with the provider's address. A failure comes back to the
// page it started from, marked, with Better Auth's error code. The flows
// themselves are in tests/integration/githubSignIn.test.ts and oidcSignIn.test.ts.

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
  it("signs in through Better Auth, back to the page, marked so the page can say how it went", async () => {
    answers({ url: "https://github.com/login/oauth/authorize?state=s", redirect: true });

    await startGitHub("signin", "/players?season=2");

    expect(await sent()).toEqual({
      path: "/backend/auth/sign-in/social",
      method: "POST",
      body: {
        provider: "github",
        callbackURL: "/players?season=2&github=signin",
        errorCallbackURL: "/players?season=2&github=signin",
        newUserCallbackURL: "/players?season=2&github=new",
      },
    });
  });

  it("sends Create account's invite code through Better Auth's OAuth state, and marks a new account's return (#393)", async () => {
    answers({ url: "https://github.com/login/oauth/authorize?state=s", redirect: true });

    await startGitHub("signin", "/players", { inviteCode: " k7f2-abcd " });

    expect(await sent()).toEqual({
      path: "/backend/auth/sign-in/social",
      method: "POST",
      body: {
        provider: "github",
        callbackURL: "/players?github=signin",
        errorCallbackURL: "/players?github=signin",
        newUserCallbackURL: "/players?github=invite",
        additionalData: { inviteCode: "k7f2-abcd" },
      },
    });
  });

  it("sends no invite code when the field is blank, and still marks a new account's return (#423)", async () => {
    answers({ url: "https://github.com/login/oauth/authorize?state=s", redirect: true });

    await startGitHub("signin", "/players", { inviteCode: "  " });

    expect((await sent()).body).toEqual({
      provider: "github",
      callbackURL: "/players?github=signin",
      errorCallbackURL: "/players?github=signin",
      newUserCallbackURL: "/players?github=new",
    });
  });

  it.each(["google", "microsoft"] as const)("marks a new %s account's return the same way (#423)", async (provider) => {
    answers({ url: "https://provider.test/authorize?state=s", redirect: true });

    await startSocial(provider, "signin", "/players");

    expect((await sent()).body).toMatchObject({ provider, newUserCallbackURL: `/players?${provider}=new` });
  });

  it("connects GitHub to the signed-in account", async () => {
    answers({ url: "https://github.com/login/oauth/authorize?state=s", redirect: true });

    await startGitHub("connect", "/settings/profile");

    expect(await sent()).toEqual({
      path: "/backend/auth/link-social",
      method: "POST",
      body: { provider: "github", callbackURL: "/settings/profile?github=connect", errorCallbackURL: "/settings/profile?github=connect" },
    });
  });

  it("throws when Better Auth refuses to start", async () => {
    answers({ message: "Unauthorized" }, 401);
    await expect(startGitHub("connect", "/settings/profile")).rejects.toThrow("Try again.");
  });
});

describe("socialReturn", () => {
  it("reads a sign-in that worked and gives the address without the mark", () => {
    expect(socialReturn("http://localhost:3000/players?season=2&github=signin")).toEqual({
      outcome: "done",
      title: "Signed in",
      href: "/players?season=2",
    });
  });

  it("reads a new account made with an invite code, which the page checks against the session (#393)", () => {
    expect(socialReturn("http://localhost:3000/players?github=invite")).toEqual({
      outcome: "done",
      title: "Account created",
      href: "/players",
      created: true,
      withInviteCode: true,
    });
  });

  it("reads a new account made without an invite code (#423)", () => {
    expect(socialReturn("http://localhost:3000/players?season=2&microsoft=new")).toEqual({
      outcome: "done",
      title: "Account created",
      href: "/players?season=2",
      created: true,
    });
  });

  it("reads a connect that worked", () => {
    expect(socialReturn("http://localhost:3000/settings/profile?github=connect")).toEqual({
      outcome: "done",
      title: "GitHub connected",
      href: "/settings/profile",
    });
  });

  it("reads a failed sign-in and gives the address without the marks", () => {
    expect(socialReturn("http://localhost:3000/players?season=2&github=signin&error=account_not_linked")).toEqual({
      outcome: "failed",
      title: "Could not sign in with GitHub",
      reason: "Verify your email on GitHub, or sign in with your email and password and connect GitHub in Settings > Profile.",
      href: "/players?season=2",
    });
  });

  it("reads a failed connect", () => {
    expect(
      socialReturn("http://localhost:3000/settings/profile?github=connect&error=account_already_linked_to_different_user&error_description=x"),
    ).toEqual({
      outcome: "failed",
      title: "Could not connect GitHub",
      reason: "That GitHub account is connected to another PongHub account. Sign in with GitHub to use that one.",
      href: "/settings/profile",
    });
  });

  it.each([
    ["google", "Google hasn't verified that account's email. Verify it in your Google account, then try again."],
    ["github", "GitHub hasn't verified that account's email. Verify it in your GitHub settings, then try again."],
    ["microsoft", "Microsoft sign-in works only for accounts made with Microsoft."],
  ])("says why connecting %s was refused (#361)", (provider, reason) => {
    expect(socialReturn(`http://localhost:3000/settings/profile?${provider}=connect&error=unable_to_link_account`)).toEqual({
      outcome: "failed",
      title: `Could not connect ${provider === "github" ? "GitHub" : provider[0].toUpperCase() + provider.slice(1)}`,
      reason,
      href: "/settings/profile",
    });
  });

  it.each(["email_not_found", "email_not_verified"])("asks for a verified email on GitHub (%s)", (code) => {
    expect(socialReturn(`http://localhost:3000/?github=signin&error=${code}`)).toEqual(
      expect.objectContaining({ outcome: "failed", reason: "Add and verify an email in your GitHub settings, then try again." }),
    );
  });

  it("says to try again for any other error", () => {
    expect(socialReturn("http://localhost:3000/?github=signin&error=please_restart_the_process")).toEqual({
      outcome: "failed",
      title: "Could not sign in with GitHub",
      reason: "Try again.",
      href: "/",
    });
  });

  it("takes cancelling on GitHub as a choice, not a failure", () => {
    expect(socialReturn("http://localhost:3000/players?github=signin&error=access_denied&error_description=The+user+denied")).toEqual({
      outcome: "cancelled",
      href: "/players",
    });
  });

  it.each([
    "http://localhost:3000/players",
    "http://localhost:3000/players?error=account_not_linked",
    "http://localhost:3000/players?github=other&error=account_not_linked",
  ])("ignores an address GitHub didn't send back: %s", (href) => {
    expect(socialReturn(href)).toBeNull();
  });
});

describe("Google and Microsoft (#360)", () => {
  it.each(["google", "microsoft"] as const)("signs in with %s, marked with its name", async (provider) => {
    answers({ url: "https://idp.test/authorize?state=s", redirect: true });

    await startSocial(provider, "signin", "/players", { inviteCode: "k7f2-abcd" });

    expect(await sent()).toEqual({
      path: "/backend/auth/sign-in/social",
      method: "POST",
      body: {
        provider,
        callbackURL: `/players?${provider}=signin`,
        errorCallbackURL: `/players?${provider}=signin`,
        newUserCallbackURL: `/players?${provider}=invite`,
        additionalData: { inviteCode: "k7f2-abcd" },
      },
    });
  });

  it.each([
    ["google", "Google"],
    ["microsoft", "Microsoft"],
  ] as const)("reads a %s sign-in that worked, and one that failed", (provider, name) => {
    expect(socialReturn(`http://localhost:3000/players?${provider}=signin`)).toEqual({ outcome: "done", title: "Signed in", href: "/players" });
    expect(socialReturn(`http://localhost:3000/players?${provider}=signin&error=account_already_linked_to_different_user`)).toEqual({
      outcome: "failed",
      title: `Could not sign in with ${name}`,
      reason: `That ${name} account is connected to another PongHub account. Sign in with ${name} to use that one.`,
      href: "/players",
    });
  });

  it("says Microsoft never signs in to an account made another way, without saying whether the email has one", () => {
    expect(socialReturn("http://localhost:3000/?microsoft=signin&error=account_not_linked")).toEqual({
      outcome: "failed",
      title: "Could not sign in with Microsoft",
      reason: "Microsoft can't sign in to an account made another way. Sign in with your password or the button you used before.",
      href: "/",
    });
  });

  it("says a Microsoft work account without an email can't sign in", () => {
    expect(socialReturn("http://localhost:3000/?microsoft=signin&error=email_not_found")).toEqual(
      expect.objectContaining({ reason: "Your Microsoft account has no email address. Sign in another way." }),
    );
  });

  it("asks for a verified email at Google when Google hadn't verified it", () => {
    expect(socialReturn("http://localhost:3000/?google=signin&error=account_not_linked")).toEqual(
      expect.objectContaining({ reason: "Verify your email in your Google account, or sign in with your password or the button you used before." }),
    );
  });

  it("takes cancelling at Microsoft as a choice, not a failure", () => {
    expect(socialReturn("http://localhost:3000/players?microsoft=signin&error=access_denied")).toEqual({ outcome: "cancelled", href: "/players" });
  });
});
