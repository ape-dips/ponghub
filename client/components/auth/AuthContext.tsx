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
import { isTokenExpired } from "./tokenExpiry";
import { rememberOpener } from "./focusReturn";
import { requestCodeToken } from "./codeApi";
import { useTokenExpiry } from "./useTokenExpiry";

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
  /** How accounts sign in here, from GET /backend/auth/status: "password", and "github" where it's set up (#359). */
  signInMethods: string[];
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

/**
 * The access-code session and the sign-in dialog's open state. The dialog is
 * AuthDialog (AuthLayer renders both). With the `accounts` toggle on the code
 * only writes in the legacy league; accounts write everywhere (useAuthGate).
 */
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
  const [signInMethods, setSignInMethods] = useState<string[]>([]);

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
        const payload = (await response.json()) as { enabled?: boolean; methods?: unknown };
        if (!isMounted || typeof payload.enabled !== "boolean") {
          return;
        }
        const methods = Array.isArray(payload.methods) ? payload.methods : [];
        const next = methods.filter((method): method is string => typeof method === "string");
        // Keep the same array when nothing changed: a new one would update every
        // consumer while the page is still hydrating (#386).
        setSignInMethods((current) => (current.join() === next.join() ? current : next));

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

  const expire = useCallback(() => {
    setToken(null);
    rememberToken(null);
    setStatus("unauthenticated");
  }, [rememberToken]);
  useTokenExpiry(token === AUTH_DISABLED_TOKEN ? null : token, expire);

  const login = useCallback(
    async (code: string) => {
      if (!isAuthEnabled) {
        setToken(AUTH_DISABLED_TOKEN);
        setStatus("authenticated");
        setIsLoginOpen(false);
        return;
      }
      const issued = await requestCodeToken(code);
      setToken(issued);
      rememberToken(issued);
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
    () => ({ token, status, isAuthEnabled, signInMethods, login, logout, openLogin, closeLogin, isLoginOpen }),
    [token, status, isAuthEnabled, signInMethods, login, logout, openLogin, closeLogin, isLoginOpen],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
