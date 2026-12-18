"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { createStore, useStore, type Store } from "@/lib/store";
import { useAuth } from "./AuthContext";
import { createAccount, fetchSession, signInWithEmail, signOutOfAccount, type AccountUser } from "./accountApi";
import { githubReturn } from "./githubSignIn";

/** Which part of the sign-in dialog opens first. */
export type SignInTab = "account" | "code";

type AccountState = {
  status: "loading" | "ready";
  user: AccountUser | null;
  /** The tab the next dialog opens on, until it closes. */
  requestedTab: SignInTab | null;
};

type AccountActions = {
  signIn: (email: string, password: string) => Promise<void>;
  /**
   * Creates the account (#355): Better Auth emails a link to verify it, which
   * signs the user in on this page. Nobody is signed in until then, so the
   * dialog stays open to say so. A non-empty invite code also joins that league.
   */
  signUp: (name: string, email: string, password: string, inviteCode?: string) => Promise<void>;
  signOut: (options?: { everywhere?: boolean }) => Promise<void>;
  /** Opens the sign-in dialog on the account tab (the header's Sign in, a write gate inside another league). */
  openAccountSignIn: () => void;
  /** A write answered 401 to the session cookie: the session ended elsewhere. Forgets the user and asks to sign in. */
  sessionEnded: () => void;
  /** Re-reads the session, after a change elsewhere (joining or leaving a league, a new league). */
  refresh: () => Promise<void>;
  /** Shows a user the server just sent back (a rename), or null once the account is deleted. */
  replaceUser: (user: AccountUser | null) => void;
};

type AccountContextValue = AccountActions & {
  /** The `accounts` toggle. Off: nothing here runs and the old access-code UI shows. */
  enabled: boolean;
  status: AccountState["status"];
  user: AccountUser | null;
  /**
   * The tab the dialog opens on. A write gate in the legacy league opens it on
   * the access code, which writes there; anything else opens it on the account.
   */
  dialogTab: SignInTab;
};

/** Never changes after mount, so loading the session doesn't touch pages still streaming in (#386, lib/store.ts). */
type AccountContextHandle = { enabled: boolean; store: Store<AccountState>; actions: AccountActions };

const AccountContext = createContext<AccountContextHandle | undefined>(undefined);

export function useAccount(): AccountContextValue {
  const context = useContext(AccountContext);
  if (!context) throw new Error("useAccount must be used within an AccountProvider");
  const { status, user, requestedTab } = useStore(context.store);
  return { ...context.actions, enabled: context.enabled, status, user, dialogTab: requestedTab ?? "code" };
}

const toastOptions = { className: "text-base", duration: 2000 };

/**
 * The account session (#267), read from GET /backend/auth/session. Signing in,
 * up and out goes through Better Auth (#355, accountApi.ts). The session
 * is an HttpOnly cookie, so the browser keeps nothing for it, and writes send
 * it by themselves (useAuthGate). Sits inside AuthProvider: the access code
 * still writes in the legacy league, and Sign out ends both.
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const enabled = isFeatureEnabled("accounts");
  const { isLoginOpen, openLogin, closeLogin, logout } = useAuth();
  const [store] = useState(() =>
    createStore<AccountState>({ status: enabled ? "loading" : "ready", user: null, requestedTab: null }),
  );

  // Forget the requested tab once the dialog closes, so the next write gate opens on the code.
  useEffect(() => {
    if (!isLoginOpen) store.set({ requestedTab: null });
  }, [isLoginOpen, store]);

  // Back from GitHub sign-in or Connect (#359), read once: the effects below
  // take the marks out of the address, and may run twice in development.
  const [fromGitHub] = useState(() => (enabled && typeof window !== "undefined" ? githubReturn(window.location.href) : null));

  useEffect(() => {
    if (!fromGitHub) return;
    window.history.replaceState(window.history.state, "", fromGitHub.href);
    if (fromGitHub.outcome === "failed") {
      toast.error(fromGitHub.title, { id: "github-return", description: fromGitHub.reason, duration: 10000 });
    }
  }, [fromGitHub]);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetchSession()
      .catch(() => null)
      .then((current) => {
        if (!live) return;
        store.set({ user: current, status: "ready" });
        // Only a session says it worked; the mark alone is just an address.
        if (current && fromGitHub?.outcome === "done") toast.success(fromGitHub.title, { ...toastOptions, id: "github-return" });
      });
    return () => {
      live = false;
    };
  }, [enabled, fromGitHub, store]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      store.set({ user: await signInWithEmail(email, password) });
      closeLogin();
      toast.success("Signed in", toastOptions);
    },
    [closeLogin, store],
  );

  const signUp = useCallback(async (name: string, email: string, password: string, inviteCode?: string) => {
    await createAccount(name, email, password, inviteCode, `${window.location.pathname}${window.location.search}`);
  }, []);

  const signOut = useCallback(
    async ({ everywhere = false }: { everywhere?: boolean } = {}) => {
      if (store.get().user) await signOutOfAccount(everywhere);
      store.set({ user: null });
      logout();
      toast.success(everywhere ? "Signed out on every device" : "Signed out", toastOptions);
    },
    [logout, store],
  );

  const openAccountSignIn = useCallback(() => {
    store.set({ requestedTab: "account" });
    openLogin();
  }, [openLogin, store]);

  const sessionEnded = useCallback(() => {
    store.set({ user: null });
    openAccountSignIn();
  }, [openAccountSignIn, store]);

  const refresh = useCallback(async () => {
    store.set({ user: await fetchSession().catch(() => null) });
  }, [store]);

  const replaceUser = useCallback((user: AccountUser | null) => store.set({ user }), [store]);

  const handle = useMemo(
    () => ({
      enabled,
      store,
      actions: { signIn, signUp, signOut, openAccountSignIn, sessionEnded, refresh, replaceUser },
    }),
    [enabled, store, signIn, signUp, signOut, openAccountSignIn, sessionEnded, refresh, replaceUser],
  );

  return <AccountContext.Provider value={handle}>{children}</AccountContext.Provider>;
}
