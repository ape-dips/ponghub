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
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { getTokenExpiry, isTokenExpired } from "./tokenExpiry";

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
        setIsLoginOpen(true);
      }
    },
    [isAuthEnabled, rememberToken],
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
      <AuthDialog />
    </AuthContext.Provider>
  );
}

/**
 * Built on the Radix Dialog so it joins the same layer stack as other modals.
 * A plain fixed overlay can't be clicked while another Radix dialog is open,
 * because Radix disables pointer events outside its topmost layer.
 */
function AuthDialog() {
  const { isLoginOpen, closeLogin } = useAuth();

  return (
    <Dialog open={isLoginOpen} onOpenChange={(open) => (open ? undefined : closeLogin())}>
      <DialogContent className="max-w-sm rounded-2xl p-6 shadow-2xl">
        {isLoginOpen ? <AuthForm /> : null}
      </DialogContent>
    </Dialog>
  );
}

function AuthForm() {
  const { closeLogin, login } = useAuth();
  const [code, setCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      await login(code);
    } catch (error) {
      toast.error("Could not sign in", {
        description: error instanceof Error ? error.message : "Unexpected error",
        className: "text-base",
      });
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <DialogTitle className="text-lg font-semibold text-foreground">Enter access code</DialogTitle>
      <DialogDescription className="mt-1 text-sm text-muted-foreground">
        Ask the maintainer for the shared code to record and edit matches.
      </DialogDescription>
      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-muted-foreground">Access code</span>
          <input
            type="password"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className="h-11 rounded-lg border border-border bg-transparent px-4 text-base text-foreground shadow-sm focus:border-ring focus:outline-none"
            placeholder="********"
            disabled={isSubmitting}
            autoFocus
          />
        </label>
        <div className="flex items-center justify-end gap-3">
          <Button type="button" variant="ghost" onClick={closeLogin} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Signing in…" : "Sign in"}
          </Button>
        </div>
      </form>
    </>
  );
}
