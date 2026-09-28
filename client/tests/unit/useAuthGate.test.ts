// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useAuthGate } from "@/components/auth/useAuthGate";
import * as AuthContextModule from "@/components/auth/AuthContext";

const makeToken = (expSeconds: number) =>
  `${Buffer.from(JSON.stringify({ type: "session", exp: expSeconds })).toString("base64url")}.sig`;
const nowSeconds = () => Math.floor(Date.now() / 1000);

describe("useAuthGate", () => {
  it("returns token and auth headers when authenticated", () => {
    const mockToken = "test-token-123";
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      token: mockToken,
      status: "authenticated",
      isAuthEnabled: true,
      login: vi.fn(),
      logout: vi.fn(),
      openLogin: vi.fn(),
      closeLogin: vi.fn(),
      isLoginOpen: false,
    });

    const { result } = renderHook(() => useAuthGate());

    expect(result.current.token).toBe(mockToken);
    expect(result.current.isAuthEnabled).toBe(true);
    expect(result.current.authHeaders).toEqual({
      "X-Ponghub-Token": mockToken,
    });
  });

  it("returns null token and empty headers when unauthenticated", () => {
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      token: null,
      status: "unauthenticated",
      isAuthEnabled: true,
      login: vi.fn(),
      logout: vi.fn(),
      openLogin: vi.fn(),
      closeLogin: vi.fn(),
      isLoginOpen: false,
    });

    const { result } = renderHook(() => useAuthGate());

    expect(result.current.token).toBeNull();
    expect(result.current.authHeaders).toEqual({});
  });

  it("ensureAuthenticated returns false and opens login when not authenticated", () => {
    const mockOpenLogin = vi.fn();
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      token: null,
      status: "unauthenticated",
      isAuthEnabled: true,
      login: vi.fn(),
      logout: vi.fn(),
      openLogin: mockOpenLogin,
      closeLogin: vi.fn(),
      isLoginOpen: false,
    });

    const { result } = renderHook(() => useAuthGate("Custom message"));

    const isAuthenticated = result.current.ensureAuthenticated();

    expect(isAuthenticated).toBe(false);
    expect(mockOpenLogin).toHaveBeenCalled();
  });

  it("ensureAuthenticated returns true when authenticated", () => {
    const mockOpenLogin = vi.fn();
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      token: makeToken(nowSeconds() + 3600),
      status: "authenticated",
      isAuthEnabled: true,
      login: vi.fn(),
      logout: vi.fn(),
      openLogin: mockOpenLogin,
      closeLogin: vi.fn(),
      isLoginOpen: false,
    });

    const { result } = renderHook(() => useAuthGate());

    const isAuthenticated = result.current.ensureAuthenticated();

    expect(isAuthenticated).toBe(true);
    expect(mockOpenLogin).not.toHaveBeenCalled();
  });

  it("ensureAuthenticated signs out and opens login when the token has expired", () => {
    const mockOpenLogin = vi.fn();
    const mockLogout = vi.fn();
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      token: makeToken(nowSeconds() - 60),
      status: "authenticated",
      isAuthEnabled: true,
      login: vi.fn(),
      logout: mockLogout,
      openLogin: mockOpenLogin,
      closeLogin: vi.fn(),
      isLoginOpen: false,
    });

    const { result } = renderHook(() => useAuthGate());

    expect(result.current.ensureAuthenticated()).toBe(false);
    expect(mockLogout).toHaveBeenCalled();
    expect(mockOpenLogin).toHaveBeenCalled();
  });

  it("ensureAuthenticated returns true when auth is disabled regardless of token", () => {
    const mockOpenLogin = vi.fn();
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      token: null,
      status: "unauthenticated",
      isAuthEnabled: false,
      login: vi.fn(),
      logout: vi.fn(),
      openLogin: mockOpenLogin,
      closeLogin: vi.fn(),
      isLoginOpen: false,
    });

    const { result } = renderHook(() => useAuthGate());

    const isAuthenticated = result.current.ensureAuthenticated();

    expect(isAuthenticated).toBe(true);
    expect(mockOpenLogin).not.toHaveBeenCalled();
  });

  it("handleUnauthorized calls logout with promptLogin true and does not throw", () => {
    const mockLogout = vi.fn();
    vi.spyOn(AuthContextModule, "useAuth").mockReturnValue({
      token: "test-token",
      status: "authenticated",
      isAuthEnabled: true,
      login: vi.fn(),
      logout: mockLogout,
      openLogin: vi.fn(),
      closeLogin: vi.fn(),
      isLoginOpen: false,
    });

    const { result } = renderHook(() => useAuthGate());

    expect(() => {
      result.current.handleUnauthorized();
    }).not.toThrow();

    expect(mockLogout).toHaveBeenCalledWith({ promptLogin: true });
  });
});
