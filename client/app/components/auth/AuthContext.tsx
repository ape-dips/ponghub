"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { API_BASE_URL } from "@/lib/config";

export const AUTH_HEADER_NAME = "X-Ponghub-Token";
const STORAGE_KEY = "ponghub:auth-token";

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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isAuthEnabled, setIsAuthEnabled] = useState(true);

  const AUTH_DISABLED_TOKEN = "auth-disabled";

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

  // Defer localStorage access to the client to avoid SSR/CSR mismatches.
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const storedToken = window.localStorage.getItem(STORAGE_KEY);
    if (storedToken) {
      setToken(storedToken);
      setStatus("authenticated");
    } else {
      setStatus("unauthenticated");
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
    [rememberToken],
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
        setIsLoginOpen(true);
      }
    },
    [rememberToken],
  );

  const openLogin = useCallback(() => {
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
      {isLoginOpen ? <AuthDialog /> : null}
    </AuthContext.Provider>
  );
}

function AuthDialog() {
  const { isLoginOpen, closeLogin, login } = useAuth();
  const [code, setCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isLoginOpen) {
    return null;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      await login(code);
    } catch (error) {
      toast.error("Login failed", {
        description: error instanceof Error ? error.message : "Unexpected error",
        className: "text-base",
      });
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <h2 className="text-lg font-semibold text-zinc-900">Enter access code</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Ask the maintainer for the shared code to unlock match editing.
        </p>
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-zinc-700">Access code</span>
            <input
              type="password"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className="h-11 rounded-lg border border-zinc-300 px-4 text-base text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
              placeholder="********"
              disabled={isSubmitting}
              autoFocus
            />
          </label>
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={closeLogin}
              className="rounded-full px-4 py-2 text-sm font-semibold text-zinc-600 transition hover:text-zinc-900"
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full bg-zinc-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Signing in..." : "Sign in"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
