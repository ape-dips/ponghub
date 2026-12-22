// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { toast } from "sonner";
import { useAuthGate } from "@/components/auth/useAuthGate";
import * as AuthContextModule from "@/components/auth/AuthContext";
import * as AccountContextModule from "@/components/auth/AccountContext";
import type { AccountUser } from "@/components/auth/accountApi";

// The write gate's wiring (#267): which dialog it opens, what it says, which
// credential it drops on a 401. The rules themselves are in writeAccess.test.ts.

const pathname = vi.hoisted(() => ({ current: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

const makeToken = (expSeconds: number) =>
  `${Buffer.from(JSON.stringify({ type: "session", exp: expSeconds })).toString("base64url")}.sig`;
const nowSeconds = () => Math.floor(Date.now() / 1000);
const TOKEN = makeToken(nowSeconds() + 3600);

const auth = (overrides: Partial<ReturnType<typeof AuthContextModule.useAuth>> = {}) => {
  const value = {
    token: null as string | null,
    status: "unauthenticated" as const,
    isAuthEnabled: true,
    signInMethods: ["password"],
    login: vi.fn(),
    logout: vi.fn(),
    openLogin: vi.fn(),
    closeLogin: vi.fn(),
    isLoginOpen: false,
    ...overrides,
  };
  vi.spyOn(AuthContextModule, "useAuth").mockReturnValue(value);
  return value;
};

const account = (overrides: Partial<ReturnType<typeof AccountContextModule.useAccount>> = {}) => {
  const value = {
    enabled: false,
    status: "ready" as const,
    user: null as AccountUser | null,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    openAccountSignIn: vi.fn(),
    signInAgain: vi.fn(),
    sessionEnded: vi.fn(),
    refresh: vi.fn(),
    replaceUser: vi.fn(),
    dialogTab: "code" as const,
    notice: null as ReturnType<typeof AccountContextModule.useAccount>["notice"],
    ...overrides,
  };
  vi.spyOn(AccountContextModule, "useAccount").mockReturnValue(value);
  return value;
};

const member = (leagueId: string, role: "member" | "admin" = "member"): AccountUser => ({
  id: "u1",
  name: "Ada",
  email: "ada@example.com",
  siteAdmin: false,
  memberships: [{ leagueId, name: `League ${leagueId}`, role }],
});

beforeEach(() => {
  pathname.current = "/";
  vi.spyOn(toast, "info").mockImplementation(() => "");
});
afterEach(() => vi.restoreAllMocks());

describe("useAuthGate with the accounts toggle off", () => {
  beforeEach(() => {
    account();
  });

  it("sends the access code once there is one", () => {
    const { openLogin } = auth({ token: TOKEN, status: "authenticated" });
    const { result } = renderHook(() => useAuthGate());
    expect(result.current.authHeaders).toEqual({ "X-Ponghub-Token": TOKEN });
    expect(result.current.signedIn).toBe(true);
    expect(result.current.ensureAllowed("player.create")).toBe(true);
    expect(openLogin).not.toHaveBeenCalled();
  });

  it("opens the access-code dialog with the caller's message when signed out", () => {
    const { openLogin } = auth();
    const { result } = renderHook(() => useAuthGate("Sign in to manage players"));
    expect(result.current.authHeaders).toEqual({});
    expect(result.current.signedIn).toBe(false);
    expect(result.current.ensureAllowed("player.create")).toBe(false);
    expect(openLogin).toHaveBeenCalledOnce();
    expect(toast.info).toHaveBeenCalledWith("Sign in to manage players", expect.anything());
  });

  it("forgets an expired code and opens the dialog", () => {
    const { logout, openLogin } = auth({ token: makeToken(nowSeconds() - 60), status: "authenticated" });
    const { result } = renderHook(() => useAuthGate());
    expect(result.current.authHeaders).toEqual({});
    expect(result.current.ensureAllowed("match.record")).toBe(false);
    expect(logout).toHaveBeenCalled();
    expect(openLogin).toHaveBeenCalled();
  });

  it("lets every write through when the server asks for no code", () => {
    const { openLogin } = auth({ isAuthEnabled: false, token: "auth-disabled", status: "authenticated" });
    const { result } = renderHook(() => useAuthGate());
    expect(result.current.ensureAllowed("player.delete")).toBe(true);
    expect(result.current.authHeaders).toEqual({});
    expect(openLogin).not.toHaveBeenCalled();
  });

  it("drops the code and asks for it again on a 401", () => {
    const { logout } = auth({ token: TOKEN, status: "authenticated" });
    const { result } = renderHook(() => useAuthGate());
    result.current.handleUnauthorized();
    expect(logout).toHaveBeenCalledWith({ promptLogin: true });
  });
});

describe("useAuthGate with the accounts toggle on", () => {
  it("writes with a member's session inside their league, with no code and no dialog", () => {
    pathname.current = "/league/k7f2/match";
    const { openLogin } = auth({ token: TOKEN, status: "authenticated" });
    const { openAccountSignIn } = account({ enabled: true, user: member("k7f2") });
    const { result } = renderHook(() => useAuthGate());
    expect(result.current.ensureAllowed("match.record")).toBe(true);
    expect(result.current.authHeaders).toEqual({});
    expect(openLogin).not.toHaveBeenCalled();
    expect(openAccountSignIn).not.toHaveBeenCalled();
  });

  it("says which role a write needs instead of opening a dialog", () => {
    pathname.current = "/league/k7f2/players";
    const { openLogin } = auth();
    const { openAccountSignIn } = account({ enabled: true, user: member("k7f2") });
    const { result } = renderHook(() => useAuthGate("Sign in to manage players"));
    expect(result.current.ensureAllowed("player.create")).toBe(false);
    expect(toast.info).toHaveBeenCalledWith("Only league admins can do that", expect.anything());
    expect(openLogin).not.toHaveBeenCalled();
    expect(openAccountSignIn).not.toHaveBeenCalled();
  });

  it("opens account sign-in inside another league, and the access code in the legacy league", () => {
    pathname.current = "/league/k7f2/match";
    const { openLogin } = auth();
    const { openAccountSignIn } = account({ enabled: true });
    const { result, rerender } = renderHook(() => useAuthGate());
    expect(result.current.signedIn).toBe(false);
    expect(result.current.ensureAllowed("match.record")).toBe(false);
    expect(openAccountSignIn).toHaveBeenCalledOnce();
    expect(openLogin).not.toHaveBeenCalled();

    pathname.current = "/match";
    rerender();
    expect(result.current.ensureAllowed("match.record")).toBe(false);
    expect(openLogin).toHaveBeenCalledOnce();
  });

  it("ends the account session on a 401 to the cookie, and keeps the code", () => {
    pathname.current = "/league/k7f2/match";
    const { logout } = auth({ token: TOKEN, status: "authenticated" });
    const { sessionEnded } = account({ enabled: true, user: member("k7f2") });
    const { result } = renderHook(() => useAuthGate());
    result.current.handleUnauthorized();
    expect(sessionEnded).toHaveBeenCalledOnce();
    expect(logout).not.toHaveBeenCalled();
  });

  it("drops the code on a 401 when the code was the credential (legacy league)", () => {
    const { logout } = auth({ token: TOKEN, status: "authenticated" });
    const { sessionEnded } = account({ enabled: true, user: member("legacy") });
    const { result } = renderHook(() => useAuthGate());
    expect(result.current.authHeaders).toEqual({ "X-Ponghub-Token": TOKEN });
    result.current.handleUnauthorized();
    expect(logout).toHaveBeenCalledWith({ promptLogin: true });
    expect(sessionEnded).not.toHaveBeenCalled();
  });
});
