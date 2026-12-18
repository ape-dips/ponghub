import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAccount,
  fetchSession,
  readUser,
  signInWithEmail,
  signOutOfAccount,
} from "@/components/auth/accountApi";
import { accountActions, accountLabel, isSignedIn } from "@/components/auth/accountActions";
import { AccountFormError } from "@/components/auth/authErrors";
import { testPassword } from "../fixtures/passwords";

const PASSWORD = testPassword();

const henrik = { id: "u1", name: "Henrik Haugen", email: "henrik@example.com", siteAdmin: false, memberships: [] };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// One fetch for the whole file: Better Auth's client keeps the fetch it found
// when it loaded, so each test changes what this one answers instead.
const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

const mockFetch = (response: Response) => {
  fetchMock.mockImplementation(async () => response);
  return fetchMock;
};

/** Answers each fetch with the next response, in order. */
const mockFetchSequence = (...responses: Response[]) => {
  fetchMock.mockImplementation(async () => responses.shift() ?? json({ error: "No more responses" }, 500));
  return fetchMock;
};

/** What the nth fetch sent, whether it was called with a URL and init or a Request. */
async function requestOf(fetch: ReturnType<typeof mockFetchSequence>, n: number) {
  const [input, init] = fetch.mock.calls[n] as [RequestInfo | URL, RequestInit | undefined];
  const request = new Request(input instanceof Request ? input : new URL(String(input), "http://localhost:3000"), init);
  const text = await request.text();
  return { method: request.method, url: request.url, body: text ? JSON.parse(text) : undefined };
}

afterEach(() => vi.unstubAllGlobals());

describe("readUser", () => {
  it("reads the user of a { user } body", () => {
    expect(readUser({ user: henrik })).toEqual(henrik);
  });

  it("reads an account made with GitHub, which has no email (#268)", () => {
    const lars = { id: "u2", name: "Lars Scott", email: null };
    expect(readUser({ user: { ...lars, siteAdmin: false, memberships: [] } })).toMatchObject(lars);
  });

  it("reads the user's leagues, by id, and whether they're a site admin (#267, #323)", () => {
    const office = { leagueId: "legacy", name: "Tromsø", role: "admin" };
    const malformed = [{ leagueId: "x", name: "X", role: "owner" }, { leagueId: 3, name: "Y", role: "member" }, { groupId: "z", name: "Z", role: "member" }];
    const body = { user: { ...henrik, siteAdmin: true, memberships: [office, ...malformed] } };
    expect(readUser(body)).toEqual({ ...henrik, siteAdmin: true, memberships: [office] });
  });

  it.each([[{ user: null }], [{}], [null], ["text"], [{ user: { id: "u1", name: "Henrik" } }]])("is null for %j", (body) => {
    expect(readUser(body)).toBeNull();
  });
});

describe("account API client", () => {
  it("reads the session's user, without sending anything", async () => {
    const fetch = mockFetch(json({ user: henrik }));
    expect(await fetchSession()).toEqual(henrik);
    expect(fetch).toHaveBeenCalledWith("/backend/auth/session", { cache: "no-store" });
  });

  it("treats a signed-out session and a failed request as signed out", async () => {
    mockFetch(json({ user: null }));
    expect(await fetchSession()).toBeNull();
    mockFetch(json({ error: "Not found" }, 404));
    expect(await fetchSession()).toBeNull();
  });

  // Sign-in, sign-up and sign-out go through Better Auth's client (#355), which calls fetch itself.
  it("signs in with Better Auth, then reads the session's user", async () => {
    const fetch = mockFetchSequence(json({ token: "t", user: { id: "u1" } }), json({ user: henrik }));
    expect(await signInWithEmail("henrik@example.com", PASSWORD)).toEqual(henrik);
    expect(await requestOf(fetch, 0)).toEqual({
      method: "POST",
      url: "http://localhost:3000/backend/auth/sign-in/email",
      body: { email: "henrik@example.com", password: PASSWORD },
    });
    expect(fetch.mock.calls[1]).toEqual(["/backend/auth/session", { cache: "no-store" }]);
  });

  it("throws our copy for Better Auth's error code, with the field at fault", async () => {
    mockFetchSequence(json({ code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }, 401));
    const caught = await signInWithEmail("henrik@example.com", "nope").catch((error: unknown) => error);
    expect(caught).toBeInstanceOf(AccountFormError);
    expect(caught).toMatchObject({ message: "Wrong email or password", field: "password" });
  });

  // #379: Better Auth's own link on sign-in would return to "/", so the client asks for one that returns here.
  it("asks for a new verification link back to this page when the email isn't verified yet", async () => {
    const fetch = mockFetchSequence(json({ code: "EMAIL_NOT_VERIFIED", message: "Email not verified" }, 403), json({ status: true }));
    const caught = await signInWithEmail("henrik@example.com", PASSWORD, "/players").catch((error: unknown) => error);
    expect(caught).toMatchObject({ message: "Verify your email first. A new link is on its way to your inbox.", field: null, code: "EMAIL_NOT_VERIFIED" });
    expect(await requestOf(fetch, 1)).toEqual({
      method: "POST",
      url: "http://localhost:3000/backend/auth/send-verification-email",
      body: { email: "henrik@example.com", callbackURL: "/players?verify=email" },
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("says so when the new verification link can't be sent", async () => {
    mockFetchSequence(json({ code: "EMAIL_NOT_VERIFIED", message: "Email not verified" }, 403), json({ message: "Too many requests" }, 429));
    await expect(signInWithEmail("henrik@example.com", PASSWORD)).rejects.toMatchObject({
      message: "Verify your email first. Could not send a new link: wait a minute and sign in again.",
      field: null,
      code: "EMAIL_NOT_VERIFIED",
    });
  });

  it("creates an account that returns to this page once verified, and signs nobody in", async () => {
    const fetch = mockFetchSequence(json({ token: null, user: { id: "u1" } }));
    await expect(createAccount("Henrik Haugen", "henrik@example.com", PASSWORD, "", "/players?x=1")).resolves.toBeUndefined();
    expect(await requestOf(fetch, 0)).toEqual({
      method: "POST",
      url: "http://localhost:3000/backend/auth/sign-up/email",
      // Marked, so the page can say how the link went (#379, emailVerification.ts).
      body: { name: "Henrik Haugen", email: "henrik@example.com", password: PASSWORD, callbackURL: "/players?x=1&verify=email" },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("sends an invite code trimmed, and leaves a blank one out", async () => {
    const fetch = mockFetchSequence(json({ token: null, user: { id: "u1" } }), json({ token: null, user: { id: "u1" } }));
    await createAccount("Henrik Haugen", "henrik@example.com", PASSWORD, "  office-code ");
    await createAccount("Henrik Haugen", "henrik@example.com", PASSWORD, "   ");
    expect((await requestOf(fetch, 0)).body).toMatchObject({ inviteCode: "office-code" });
    expect((await requestOf(fetch, 1)).body).not.toHaveProperty("inviteCode");
  });

  it("throws our hooks' copy for a wrong invite code", async () => {
    mockFetchSequence(json({ code: "WRONG_INVITE_CODE", message: "Wrong invite code" }, 400));
    await expect(createAccount("Henrik", "henrik@example.com", PASSWORD, "nope")).rejects.toMatchObject({
      message: "Wrong invite code",
      field: "inviteCode",
    });
  });

  it("refuses a sign-in whose session can't be read", async () => {
    mockFetchSequence(json({ token: "t", user: { id: "u1" } }), json({ user: null }));
    await expect(signInWithEmail("henrik@example.com", PASSWORD)).rejects.toThrow("Could not sign in. Try again.");
  });

  it("signs out of Better Auth, and nothing else", async () => {
    const fetch = mockFetchSequence(json({ success: true }));
    await signOutOfAccount();
    expect(await requestOf(fetch, 0)).toMatchObject({ method: "POST", url: "http://localhost:3000/backend/auth/sign-out" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("signs out everywhere: Better Auth revokes every session, then signs this browser out", async () => {
    const fetch = mockFetchSequence(json({ status: true }), json({ success: true }));
    await signOutOfAccount(true);
    expect(await requestOf(fetch, 0)).toMatchObject({ method: "POST", url: "http://localhost:3000/backend/auth/revoke-sessions" });
    expect(await requestOf(fetch, 1)).toMatchObject({ url: "http://localhost:3000/backend/auth/sign-out" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("signs out everywhere when the session has already ended", async () => {
    const fetch = mockFetchSequence(json({ code: "UNAUTHORIZED", message: "Unauthorized" }, 401), json({ success: true }));
    await expect(signOutOfAccount(true)).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("throws when signing out fails", async () => {
    mockFetchSequence(json({ message: "Internal" }, 500));
    await expect(signOutOfAccount()).rejects.toThrow("Try again.");
  });
});

describe("account menu", () => {
  it("is a plain Sign in button until something is signed in", () => {
    expect(isSignedIn({ user: null, hasCode: false, codeRequired: true })).toBe(false);
    expect(isSignedIn({ user: henrik, hasCode: false, codeRequired: true })).toBe(true);
    expect(isSignedIn({ user: null, hasCode: true, codeRequired: true })).toBe(true);
  });

  it("offers the access code to an account that has none, and signing out everywhere", () => {
    expect(accountActions({ user: henrik, hasCode: false, codeRequired: true })).toEqual(["enterCode", "signOut", "signOutEverywhere"]);
  });

  it("offers nothing to add once the account and the code are both in", () => {
    expect(accountActions({ user: henrik, hasCode: true, codeRequired: true })).toEqual(["signOut", "signOutEverywhere"]);
  });

  it("offers an account to someone signed in with only the code", () => {
    expect(accountActions({ user: null, hasCode: true, codeRequired: true })).toEqual(["signInEmail", "signOut"]);
  });

  it("never offers a code the server doesn't ask for", () => {
    expect(accountActions({ user: henrik, hasCode: false, codeRequired: false })).toEqual(["signOut", "signOutEverywhere"]);
  });

  it("labels the trigger with the account's name, or as signed in", () => {
    expect(accountLabel({ user: henrik, hasCode: false, codeRequired: true })).toBe("Henrik Haugen");
    expect(accountLabel({ user: null, hasCode: true, codeRequired: true })).toBe("Signed in");
  });
});
