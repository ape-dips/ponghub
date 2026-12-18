"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { API_BASE_URL } from "@/lib/config";
import { createStore, useStore, type Store } from "@/lib/store";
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

type AuthState = {
  token: string | null;
  status: AuthStatus;
  isAuthEnabled: boolean;
  /** How accounts sign in here, from GET /backend/auth/status: "password", and "github" where it's set up (#359). */
  signInMethods: string[];
  isLoginOpen: boolean;
};

type AuthActions = {
  login: (code: string) => Promise<void>;
  logout: (options?: LogoutOptions) => void;
  openLogin: () => void;
  closeLogin: () => void;
};

type AuthContextValue = AuthState & AuthActions;

/** Never changes after mount, so loading the session doesn't touch pages still streaming in (#386, lib/store.ts). */
type AuthContextHandle = { store: Store<AuthState>; actions: AuthActions };

const AuthContext = createContext<AuthContextHandle | undefined>(undefined);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  const state = useStore(context.store);
  return { ...state, ...context.actions };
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

/** What the server renders: it can't see the browser's stored token. */
const SERVER_STATE: AuthState = { token: null, status: "loading", isAuthEnabled: true, signInMethods: [], isLoginOpen: false };

function createAuthStore(): Store<AuthState> {
  if (typeof window === "undefined") return createStore(SERVER_STATE);
  const token = readStoredToken();
  return createStore<AuthState>(
    { token, status: token ? "authenticated" : "unauthenticated", isAuthEnabled: true, signInMethods: [], isLoginOpen: false },
    SERVER_STATE,
  );
}

function rememberToken(value: string | null) {
  if (typeof window === "undefined") {
    return;
  }
  if (value) {
    window.localStorage.setItem(STORAGE_KEY, value);
  } else {
    window.localStorage.removeItem(STORAGE_KEY);
  }
}

/**
 * The access-code session and the sign-in dialog's open state. The dialog is
 * AuthDialog (AuthLayer renders both). With the `accounts` toggle on the code
 * only writes in the legacy league; accounts write everywhere (useAuthGate).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createAuthStore);
  const { token } = useStore(store);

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
        // The same array when nothing changed, so its readers don't render again for nothing.
        store.set((current) => ({ signInMethods: current.signInMethods.join() === next.join() ? current.signInMethods : next }));

        if (!payload.enabled) {
          store.set({ isAuthEnabled: false, token: AUTH_DISABLED_TOKEN, status: "authenticated", isLoginOpen: false });
          rememberToken(null);
          return;
        }

        store.set((current) => ({
          isAuthEnabled: true,
          token: current.token === AUTH_DISABLED_TOKEN ? null : current.token,
          status:
            current.status === "authenticated" && current.token === AUTH_DISABLED_TOKEN
              ? "unauthenticated"
              : current.status,
        }));
      } catch {
        // Assume auth is enabled if the status endpoint is unavailable.
      }
    };

    void loadAuthStatus();
    return () => {
      isMounted = false;
    };
  }, [store, token]);

  const expire = useCallback(() => {
    store.set({ token: null, status: "unauthenticated" });
    rememberToken(null);
  }, [store]);
  useTokenExpiry(token === AUTH_DISABLED_TOKEN ? null : token, expire);

  const login = useCallback(
    async (code: string) => {
      if (!store.get().isAuthEnabled) {
        store.set({ token: AUTH_DISABLED_TOKEN, status: "authenticated", isLoginOpen: false });
        return;
      }
      const issued = await requestCodeToken(code);
      rememberToken(issued);
      store.set({ token: issued, status: "authenticated", isLoginOpen: false });
      toast.success("Signed in", { className: "text-base", duration: 2000 });
    },
    [store],
  );

  const logout = useCallback(
    (options?: LogoutOptions) => {
      if (!store.get().isAuthEnabled) {
        store.set({ isLoginOpen: false });
        return;
      }
      rememberToken(null);
      if (options?.promptLogin) rememberOpener();
      store.set({ token: null, status: "unauthenticated", ...(options?.promptLogin ? { isLoginOpen: true } : {}) });
    },
    [store],
  );

  const openLogin = useCallback(() => {
    rememberOpener();
    store.set({ isLoginOpen: true });
  }, [store]);

  const closeLogin = useCallback(() => {
    store.set({ isLoginOpen: false });
  }, [store]);

  const handle = useMemo(
    () => ({ store, actions: { login, logout, openLogin, closeLogin } }),
    [store, login, logout, openLogin, closeLogin],
  );

  return <AuthContext.Provider value={handle}>{children}</AuthContext.Provider>;
}
