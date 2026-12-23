"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { createStore, useStore, type Store } from "@/lib/store";
import { useAuth } from "./AuthContext";
import { createAccount, fetchSession, signInWithEmail, signOutOfAccount, type AccountUser } from "./accountApi";
import { accountCreated, inviteUnused, socialReturn, type SocialReturn } from "./socialSignIn";
import { AccountFormError } from "./authErrors";
import { VERIFY_NOTICES, verifyReturn, type VerifyNotice } from "./emailVerification";

/** Which part of the sign-in dialog opens first. */
export type SignInTab = "account" | "code";

type AccountState = {
  status: "loading" | "ready";
  user: AccountUser | null;
  /** The tab the next dialog opens on, until it closes. */
  requestedTab: SignInTab | null;
  /** What the next dialog says first, until it closes: back from a verification link that didn't sign in (#379). */
  notice: VerifyNotice | null;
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
  /**
   * Signs out of this session only and opens the sign-in dialog, saying why
   * (#438): Better Auth wants a session from the last day for some changes. The
   * access code stays, and signing in comes back to this page.
   */
  signInAgain: () => Promise<void>;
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
  notice: VerifyNotice | null;
};

/** Never changes after mount, so loading the session doesn't touch pages still streaming in (#386, lib/store.ts). */
type AccountContextHandle = { enabled: boolean; store: Store<AccountState>; actions: AccountActions };

const AccountContext = createContext<AccountContextHandle | undefined>(undefined);

export function useAccount(): AccountContextValue {
  const context = useContext(AccountContext);
  if (!context) throw new Error("useAccount must be used within an AccountProvider");
  const { status, user, requestedTab, notice } = useStore(context.store);
  return { ...context.actions, enabled: context.enabled, status, user, dialogTab: requestedTab ?? "code", notice };
}

const NO_ACCOUNTS = createStore<AccountState>({ status: "ready", user: null, requestedTab: null, notice: null });

/**
 * The signed-in user, or null: signed out, still loading, accounts off or no
 * provider around (a component test). For display only, like the Leaderboard's
 * own row (#312), where "not known yet" and "nobody" look the same.
 */
export function useSignedInUser(): AccountUser | null {
  const context = useContext(AccountContext);
  return useStore(context?.store ?? NO_ACCOUNTS).user;
}

/**
 * Whether the session has loaded: "loading" until then, always "ready" with accounts
 * off or no provider around. A page that was given the session by the server
 * goes by that until this says "ready" (#476).
 */
export function useSessionStatus(): AccountState["status"] {
  const context = useContext(AccountContext);
  return useStore(context?.store ?? NO_ACCOUNTS).status;
}

const toastOptions = { className: "text-base", duration: 2000 };

const SIGN_IN_AGAIN: VerifyNotice = { text: "Sign in again to continue. You'll come back to this page.", mode: "signin" };

/**
 * Signed in with Google, Microsoft (#360) or GitHub (#359). A new account (#423)
 * says so, with the email, and where to join a league when it's in none. One
 * made with an invite code (#393) joined that league, or nothing for a wrong
 * code: then it says why, and where to enter the code again.
 */
function saySocialWorked(back: Extract<SocialReturn, { outcome: "done" }>, user: AccountUser) {
  const inLeague = user.memberships.length > 0;
  const who = user.email ?? user.name; // no email for an account made with GitHub before #356 or hiding it
  if (back.withInviteCode && !inLeague) {
    const unused = inviteUnused(who);
    toast.error(unused.title, { id: "social-return", description: unused.reason, duration: 10000 });
  } else if (back.created) {
    toast.success(back.title, { ...toastOptions, id: "social-return", ...accountCreated(who, inLeague) });
  } else toast.success(back.title, { ...toastOptions, id: "social-return" });
}

/** This page, where a verification link returns to. */
const here = () => `${window.location.pathname}${window.location.search}`;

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
    createStore<AccountState>({ status: enabled ? "loading" : "ready", user: null, requestedTab: null, notice: null }),
  );

  // Forget the requested tab once the dialog closes, so the next write gate opens on the code.
  useEffect(() => {
    if (!isLoginOpen) store.set({ requestedTab: null, notice: null });
  }, [isLoginOpen, store]);

  /** Opens the dialog on the account, saying `notice` first. */
  const openWithNotice = useCallback(
    (notice: VerifyNotice) => {
      store.set({ requestedTab: "account", notice });
      openLogin();
    },
    [openLogin, store],
  );

  // Back from a social sign-in or Connect (#359, #360), read once: the effects below
  // take the marks out of the address, and may run twice in development.
  const [fromSocial] = useState(() => (enabled && typeof window !== "undefined" ? socialReturn(window.location.href) : null));
  // Back from the verification link (#379), read once the same way.
  const [fromEmail] = useState(() => (enabled && typeof window !== "undefined" ? verifyReturn(window.location.href) : null));

  useEffect(() => {
    if (!fromSocial) return;
    window.history.replaceState(window.history.state, "", fromSocial.href);
    if (fromSocial.outcome === "failed") {
      toast.error(fromSocial.title, { id: "social-return", description: fromSocial.reason, duration: 10000 });
    }
  }, [fromSocial]);

  // An expired or broken link: the dialog says so, on the sign-in that sends a new one.
  useEffect(() => {
    if (!fromEmail) return;
    window.history.replaceState(window.history.state, "", fromEmail.href);
    if (fromEmail.outcome === "failed") openWithNotice(fromEmail.notice);
  }, [fromEmail, openWithNotice]);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetchSession()
      .catch(() => null)
      .then((current) => {
        if (!live) return;
        store.set({ user: current, status: "ready" });
        // Only a session says it worked; the mark alone is just an address.
        if (current && fromSocial?.outcome === "done") saySocialWorked(fromSocial, current);
        // The link signs in the browser that opens it. Opened before or in
        // another browser, it has verified the email but signed nobody in here.
        if (fromEmail?.outcome === "done") {
          if (current) toast.success("Email verified", { ...toastOptions, id: "email-verified" });
          else openWithNotice(VERIFY_NOTICES.signIn);
        }
      });
    return () => {
      live = false;
    };
  }, [enabled, fromSocial, fromEmail, openWithNotice, store]);

  // A verification link is on its way (#379). On a phone it often opens in
  // another tab, which signs that tab's browser in; this tab reads the session
  // again each time it's shown, until someone is signed in. Nothing listens
  // until this tab has asked for a link.
  const stopWaiting = useRef<(() => void) | null>(null);
  const awaitVerification = useCallback(() => {
    if (stopWaiting.current) return;
    const stop = () => {
      document.removeEventListener("visibilitychange", onShown);
      stopWaiting.current = null;
    };
    function onShown() {
      if (document.visibilityState !== "visible") return;
      if (store.get().user) return stop();
      void fetchSession()
        .catch(() => null)
        .then((current) => {
          if (!current || store.get().user || !stopWaiting.current) return;
          stop();
          store.set({ user: current });
          closeLogin();
          toast.success("Email verified", { ...toastOptions, id: "email-verified" });
        });
    }
    document.addEventListener("visibilitychange", onShown);
    stopWaiting.current = stop;
  }, [closeLogin, store]);
  useEffect(() => () => stopWaiting.current?.(), []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      try {
        store.set({ user: await signInWithEmail(email, password, here()) });
      } catch (caught) {
        // Unverified: a new link is on its way, or an earlier one still works.
        if (caught instanceof AccountFormError && (caught.code === "EMAIL_NOT_VERIFIED" || caught.code === "LINK_NOT_SENT")) awaitVerification();
        throw caught;
      }
      closeLogin();
      toast.success("Signed in", toastOptions);
    },
    [awaitVerification, closeLogin, store],
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string, inviteCode?: string) => {
      await createAccount(name, email, password, inviteCode, here());
      awaitVerification();
    },
    [awaitVerification],
  );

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

  const signInAgain = useCallback(async () => {
    const email = store.get().user?.email ?? undefined;
    await signOutOfAccount();
    store.set({ user: null });
    openWithNotice(email ? { ...SIGN_IN_AGAIN, email } : SIGN_IN_AGAIN);
  }, [openWithNotice, store]);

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
      actions: { signIn, signUp, signOut, openAccountSignIn, signInAgain, sessionEnded, refresh, replaceUser },
    }),
    [enabled, store, signIn, signUp, signOut, openAccountSignIn, signInAgain, sessionEnded, refresh, replaceUser],
  );

  return <AccountContext.Provider value={handle}>{children}</AccountContext.Provider>;
}
