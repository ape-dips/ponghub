import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionNotFreshError, disconnectSignInMethod, listSignInMethods, methodRows } from "@/components/settings/methodRows";
import { signedInTooLongAgo } from "@/components/settings/settingsApi";

// Settings > Profile's sign-in methods (#361): which rows show, what each one
// can do, and Better Auth's list-accounts and unlink-account as the page calls
// them. The endpoints themselves: tests/integration/signInMethods.test.ts.

const listed = (...providerIds: string[]) => providerIds.map((providerId) => ({ id: `acc-${providerId}`, providerId }));

describe("methodRows", () => {
  it("shows the password, then each offered provider, each with what it can do", () => {
    expect(methodRows(listed("credential", "github"), ["google", "microsoft", "github"])).toEqual([
      { method: "password", name: "Password", accountId: "acc-credential", action: "disconnect", reason: null },
      { method: "google", name: "Google", accountId: null, action: "connect", reason: null },
      {
        method: "microsoft",
        name: "Microsoft",
        accountId: null,
        action: null,
        reason: "Microsoft sign-in works only for accounts made with Microsoft.",
      },
      { method: "github", name: "GitHub", accountId: "acc-github", action: "disconnect", reason: null },
    ]);
  });

  it("leaves out providers that aren't set up, unless the account already signs in with one", () => {
    expect(methodRows(listed("credential", "google"), []).map((row) => row.method)).toEqual(["password", "google"]);
  });

  it("keeps the only method: no Disconnect, and says why", () => {
    expect(methodRows(listed("github"), ["github"])).toEqual([
      { method: "password", name: "Password", accountId: null, action: "connect", reason: null },
      { method: "github", name: "GitHub", accountId: "acc-github", action: "keep", reason: "GitHub is your only way to sign in, so it stays connected." },
    ]);
    expect(methodRows(listed("credential"), [])[0]).toMatchObject({ action: "keep", reason: "Your password is your only way to sign in, so it stays." });
  });

  it("lets a Microsoft account disconnect Microsoft once it has another way in", () => {
    expect(methodRows(listed("microsoft", "google"), ["google", "microsoft"]).find((row) => row.method === "microsoft")).toMatchObject({
      action: "disconnect",
      reason: null,
    });
  });

  it("ignores sign-in methods it doesn't know", () => {
    expect(methodRows(listed("credential", "passkey"), []).map((row) => row.method)).toEqual(["password"]);
  });
});

const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const answers = (body: unknown, status = 200) =>
  fetchMock.mockImplementation(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

async function sent() {
  const [input, init] = fetchMock.mock.calls[0] as [RequestInfo | URL, RequestInit | undefined];
  const request = new Request(input instanceof Request ? input : new URL(String(input), "http://localhost:3000"), init);
  const text = await request.text();
  return { path: new URL(request.url).pathname, method: request.method, body: text ? (JSON.parse(text) as unknown) : undefined };
}

describe("listSignInMethods", () => {
  it("asks Better Auth's list-accounts", async () => {
    answers([{ id: "a1", providerId: "credential", accountId: "u1", userId: "u1", scopes: [] }]);

    expect(await listSignInMethods()).toEqual([{ id: "a1", providerId: "credential" }]);
    expect(await sent()).toMatchObject({ path: "/backend/auth/list-accounts", method: "GET" });
  });

  it("throws the reason when it can't", async () => {
    answers({ code: "UNAUTHORIZED", message: "Unauthorized" }, 401);
    await expect(listSignInMethods()).rejects.toThrow("You are signed out. Sign in again.");
  });
});

describe("disconnectSignInMethod", () => {
  it("asks Better Auth's unlink-account for that account", async () => {
    answers({ status: true });

    await disconnectSignInMethod("acc-github");

    expect(await sent()).toEqual({ path: "/backend/auth/unlink-account", method: "POST", body: { accountId: "acc-github" } });
  });

  it.each([
    ["FAILED_TO_UNLINK_LAST_ACCOUNT", 400, "It's your only way to sign in."],
    ["ACCOUNT_NOT_FOUND", 400, "It's no longer connected. Reload the page."],
    ["UNAUTHORIZED", 401, "You are signed out. Sign in again."],
    ["SOMETHING_NEW", 500, "Try again."],
  ])("says what %s means", async (code, status, reason) => {
    answers({ code, message: "Better Auth's own words" }, status);
    await expect(disconnectSignInMethod("acc-github")).rejects.toThrow(reason);
  });

  it("tells a session that's too old apart, so the page can ask to sign in again (#438)", async () => {
    answers({ code: "SESSION_NOT_FRESH", message: "Session is not fresh" }, 403);
    const refused = disconnectSignInMethod("acc-github");
    await expect(refused).rejects.toBeInstanceOf(SessionNotFreshError);
    await expect(refused).rejects.toThrow("You signed in more than a day ago.");
  });
});

describe("signedInTooLongAgo (#438)", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");

  it.each([
    ["no check", null, false],
    ["still within the day", "2026-12-22T12:00:00.001Z", false],
    ["the moment Better Auth stops taking it", "2026-12-22T12:00:00.000Z", true],
    ["past it", "2026-12-21T12:00:00.000Z", true],
  ])("%s", (_, freshUntil, expected) => {
    expect(signedInTooLongAgo(freshUntil, now)).toBe(expected);
  });
});
