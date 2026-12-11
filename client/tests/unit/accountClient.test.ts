import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAccount,
  fetchSession,
  readUser,
  signInWithEmail,
  signOutOfAccount,
} from "@/components/auth/accountApi";
import { accountActions, accountLabel, isSignedIn } from "@/components/auth/accountActions";

const jim = { id: "u1", name: "Jim Halpert", email: "jim@example.com" };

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
    expect(readUser({ user: jim })).toEqual(jim);
  });

  it("reads an account made with GitHub, which has no email (#268)", () => {
    const michael = { id: "u2", name: "Michael Scott", email: null };
    expect(readUser({ user: { ...michael, siteAdmin: false, memberships: [] } })).toMatchObject(michael);
  });

  it.each([[{ user: null }], [{}], [null], ["text"], [{ user: { id: "u1", name: "Jim" } }]])("is null for %j", (body) => {
    expect(readUser(body)).toBeNull();
  });
});

describe("account API client", () => {
  it("reads the session's user, without sending anything", async () => {
    const fetch = mockFetch(json({ user: jim }));
    expect(await fetchSession()).toEqual(jim);
    expect(fetch).toHaveBeenCalledWith("/backend/auth/session", { cache: "no-store" });
  });

  it("treats a signed-out session and a failed request as signed out", async () => {
    mockFetch(json({ user: null }));
    expect(await fetchSession()).toBeNull();
    mockFetch(json({ error: "Not found" }, 404));
    expect(await fetchSession()).toBeNull();
  });

  it("signs in with a JSON body and returns the user", async () => {
    const fetch = mockFetch(json({ user: jim }));
    expect(await signInWithEmail("jim@example.com", "secret-pass")).toEqual(jim);
    expect(fetch).toHaveBeenCalledWith("/backend/auth/signin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "jim@example.com", password: "secret-pass" }),
      cache: "no-store",
    });
  });

  it("throws the server's reason when sign-in is refused", async () => {
    mockFetch(json({ error: "Wrong email or password" }, 401));
    await expect(signInWithEmail("jim@example.com", "nope")).rejects.toThrow("Wrong email or password");
  });

  it("creates an account and throws the server's reason on a conflict", async () => {
    const fetch = mockFetch(json({ user: jim }, 201));
    expect(await createAccount("Jim Halpert", "jim@example.com", "secret-pass")).toEqual(jim);
    expect(fetch.mock.calls[0]).toEqual([
      "/backend/auth/signup",
      expect.objectContaining({ body: JSON.stringify({ name: "Jim Halpert", email: "jim@example.com", password: "secret-pass" }) }),
    ]);

    mockFetch(json({ error: "An account with this email already exists" }, 409));
    await expect(createAccount("Jim", "jim@example.com", "secret-pass")).rejects.toThrow("An account with this email already exists");
  });

  it("refuses a success response without a user", async () => {
    mockFetch(json({ ok: true }));
    await expect(signInWithEmail("jim@example.com", "secret-pass")).rejects.toThrow("Received an invalid response from the server");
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
    expect(isSignedIn({ user: jim, hasCode: false, codeRequired: true })).toBe(true);
    expect(isSignedIn({ user: null, hasCode: true, codeRequired: true })).toBe(true);
  });

  it("offers the access code to an account that has none, and signing out everywhere", () => {
    expect(accountActions({ user: jim, hasCode: false, codeRequired: true })).toEqual(["enterCode", "signOut", "signOutEverywhere"]);
  });

  it("offers nothing to add once the account and the code are both in", () => {
    expect(accountActions({ user: jim, hasCode: true, codeRequired: true })).toEqual(["signOut", "signOutEverywhere"]);
  });

  it("offers an account to someone signed in with only the code", () => {
    expect(accountActions({ user: null, hasCode: true, codeRequired: true })).toEqual(["signInEmail", "signOut"]);
  });

  it("never offers a code the server doesn't ask for", () => {
    expect(accountActions({ user: jim, hasCode: false, codeRequired: false })).toEqual(["signOut", "signOutEverywhere"]);
  });

  it("labels the trigger with the account's name, or as signed in", () => {
    expect(accountLabel({ user: jim, hasCode: false, codeRequired: true })).toBe("Jim Halpert");
    expect(accountLabel({ user: null, hasCode: true, codeRequired: true })).toBe("Signed in");
  });
});
