"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { API_BASE_URL } from "@/lib/config";
import { getTokenExpiry, isTokenExpired } from "./tokenExpiry";
import { rememberOpener } from "./focusReturn";

export const AUTH_HEADER_NAME = "X-Ponghub-Token";
const STORAGE_KEY = "ponghub:auth-token";
const AUTH_DISABLED_TOKEN = "auth-disabled";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

type LogoutOptions = {
  promptLogin?: boolean;
};

type AuthContextValue = {
  token: string | null;
  status: AuthStatus;
  isAuthEnabled: boolean;
  login: (code: string) => Promise<void>;
  logout: (options?: LogoutOptions) => void;
  openLogin: () => void;
  closeLogin: () => void;
  isLoginOpen: boolean;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

// Browsers clamp setTimeout delays above 2^31-1 ms (~24.8 days) to fire immediately.
const MAX_TIMEOUT_MS = 2_147_483_647;

function readStoredToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored && isTokenExpired(stored)) {
    window.localStorage.removeItem(STORAGE_KEY);
    return null;
  }
  return stored;
}

/** The access-code session. The sign-in dialog is AuthDialog (AuthLayer renders both). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(readStoredToken);
  const [status, setStatus] = useState<AuthStatus>(() => {
    if (typeof window === "undefined") {
      return "loading";
    }
    return readStoredToken() ? "authenticated" : "unauthenticated";
  });
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isAuthEnabled, setIsAuthEnabled] = useState(true);

  const rememberToken = useCallback((value: string | null) => {
    if (typeof window === "undefined") {
      return;
    }
    if (value) {
      window.localStorage.setItem(STORAGE_KEY, value);
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadAuthStatus = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/auth/status`, { cache: "no-store" });
        if (!response.ok) {
          return;
        }
        const payload = (await response.json()) as { enabled?: boolean };
        if (!isMounted || typeof payload.enabled !== "boolean") {
          return;
        }

        setIsAuthEnabled(payload.enabled);

        if (!payload.enabled) {
          setToken(AUTH_DISABLED_TOKEN);
          setStatus("authenticated");
          setIsLoginOpen(false);
          rememberToken(null);
          return;
        }

        setToken((current) => (current === AUTH_DISABLED_TOKEN ? null : current));
        setStatus((currentStatus) =>
          currentStatus === "authenticated" && token === AUTH_DISABLED_TOKEN
            ? "unauthenticated"
            : currentStatus,
        );
      } catch {
        // Assume auth is enabled if the status endpoint is unavailable.
      }
    };

    void loadAuthStatus();
    return () => {
      isMounted = false;
    };
  }, [rememberToken, token]);

  // Drop the session as soon as it expires, so the UI shows "Sign in" instead of
  // letting the user fill in a form that the server will reject.
  useEffect(() => {
    if (!token || token === AUTH_DISABLED_TOKEN) {
      return;
    }

    const expireIfStale = () => {
      if (isTokenExpired(token)) {
        setToken(null);
        rememberToken(null);
        setStatus("unauthenticated");
      }
    };

    expireIfStale();

    const exp = getTokenExpiry(token);
    const timeoutId =
      exp === null
        ? undefined
        : window.setTimeout(expireIfStale, Math.min(Math.max(exp * 1000 - Date.now(), 0), MAX_TIMEOUT_MS));

    // Timers pause while a laptop sleeps, so re-check when the tab comes back.
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        expireIfStale();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [token, rememberToken]);

  const login = useCallback(
    async (code: string) => {
      if (!isAuthEnabled) {
        setToken(AUTH_DISABLED_TOKEN);
        setStatus("authenticated");
        setIsLoginOpen(false);
        return;
      }
      const trimmed = code.trim();
      if (!trimmed) {
        throw new Error("Enter the access code");
      }

      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ code: trimmed }),
      });

      if (!response.ok) {
        const raw = await response.text();
        let message = "Unable to verify code";
        if (raw.trim()) {
          try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed.error === "string" && parsed.error.trim()) {
              message = parsed.error.trim();
            } else {
              message = raw.trim();
            }
          } catch {
            message = raw.trim();
          }
        }
        throw new Error(message);
      }

      const payload = (await response.json()) as { token?: string };
      if (!payload.token) {
        throw new Error("Received an invalid response from the server");
      }

      setToken(payload.token);
      rememberToken(payload.token);
      setStatus("authenticated");
      setIsLoginOpen(false);
      toast.success("Signed in", { className: "text-base", duration: 2000 });
    },
    [isAuthEnabled, rememberToken],
  );

  const logout = useCallback(
    (options?: LogoutOptions) => {
      if (!isAuthEnabled) {
        setIsLoginOpen(false);
        return;
      }
      setToken(null);
      rememberToken(null);
      setStatus("unauthenticated");
      if (options?.promptLogin) {
        rememberOpener();
        setIsLoginOpen(true);
      }
    },
    [isAuthEnabled, rememberToken],
  );

  const openLogin = useCallback(() => {
    rememberOpener();
    setIsLoginOpen(true);
  }, []);

  const closeLogin = useCallback(() => {
    setIsLoginOpen(false);
  }, []);

  const value = useMemo(
    () => ({ token, status, isAuthEnabled, login, logout, openLogin, closeLogin, isLoginOpen }),
    [token, status, isAuthEnabled, login, logout, openLogin, closeLogin, isLoginOpen],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
