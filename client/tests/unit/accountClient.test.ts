import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAccount,
  fetchSession,
  readUser,
  signInWithEmail,
  signOutOfAccount,
} from "@/components/auth/accountApi";
import { accountActions, accountLabel, isSignedIn } from "@/components/auth/accountActions";

const henrik = { id: "u1", name: "Henrik Haugen", email: "henrik@example.com", siteAdmin: false, memberships: [] };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const mockFetch = (response: Response) => {
  const fetch = vi.fn(async () => response);
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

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
    const office = { leagueId: "legacy", name: "Office", role: "admin" };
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

  it("signs in with a JSON body and returns the user", async () => {
    const fetch = mockFetch(json({ user: henrik }));
    expect(await signInWithEmail("henrik@example.com", "secret-pass")).toEqual(henrik);
    expect(fetch).toHaveBeenCalledWith("/backend/auth/signin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "henrik@example.com", password: "secret-pass" }),
      cache: "no-store",
    });
  });

  it("throws the server's reason when sign-in is refused", async () => {
    mockFetch(json({ error: "Wrong email or password" }, 401));
    await expect(signInWithEmail("henrik@example.com", "nope")).rejects.toThrow("Wrong email or password");
  });

  it("creates an account and throws the server's reason on a conflict", async () => {
    const fetch = mockFetch(json({ user: henrik }, 201));
    expect(await createAccount("Henrik Haugen", "henrik@example.com", "secret-pass")).toEqual(henrik);
    expect(fetch.mock.calls[0]).toEqual([
      "/backend/auth/signup",
      expect.objectContaining({ body: JSON.stringify({ name: "Henrik Haugen", email: "henrik@example.com", password: "secret-pass" }) }),
    ]);

    mockFetch(json({ error: "An account with this email already exists" }, 409));
    await expect(createAccount("Henrik", "henrik@example.com", "secret-pass")).rejects.toThrow("An account with this email already exists");
  });

  it("sends an invite code trimmed, and leaves a blank one out", async () => {
    let fetch = mockFetch(json({ user: henrik }, 201));
    await createAccount("Henrik Haugen", "henrik@example.com", "secret-pass", "  office-code ");
    expect(fetch.mock.calls[0]).toEqual([
      "/backend/auth/signup",
      expect.objectContaining({
        body: JSON.stringify({ name: "Henrik Haugen", email: "henrik@example.com", password: "secret-pass", inviteCode: "office-code" }),
      }),
    ]);

    fetch = mockFetch(json({ user: henrik }, 201));
    await createAccount("Henrik Haugen", "henrik@example.com", "secret-pass", "   ");
    expect(fetch.mock.calls[0]).toEqual([
      "/backend/auth/signup",
      expect.objectContaining({ body: JSON.stringify({ name: "Henrik Haugen", email: "henrik@example.com", password: "secret-pass" }) }),
    ]);
  });

  it("refuses a success response without a user", async () => {
    mockFetch(json({ ok: true }));
    await expect(signInWithEmail("henrik@example.com", "secret-pass")).rejects.toThrow("Received an invalid response from the server");
  });

  it("signs out here, or everywhere with ?everywhere=1", async () => {
    let fetch = mockFetch(new Response(null, { status: 204 }));
    await signOutOfAccount();
    expect(fetch).toHaveBeenCalledWith("/backend/auth/signout", expect.objectContaining({ method: "POST", body: undefined }));

    fetch = mockFetch(new Response(null, { status: 204 }));
    await signOutOfAccount(true);
    expect(fetch).toHaveBeenCalledWith("/backend/auth/signout?everywhere=1", expect.objectContaining({ method: "POST" }));

    mockFetch(json({ error: "Sign in to sign out everywhere" }, 401));
    await expect(signOutOfAccount(true)).rejects.toThrow("Sign in to sign out everywhere");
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
