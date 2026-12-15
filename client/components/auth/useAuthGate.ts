"use client";

import { toast } from "sonner";
import type { Action } from "@/lib/permissions";
import { useLeagueId } from "@/components/league/useLeague";
import { useAuth } from "./AuthContext";
import { useAccount } from "./AccountContext";
import { isTokenExpired } from "./tokenExpiry";
import { decideWrite, sendsAccessCode, writeHeaders, type WriteState } from "./writeAccess";

const DEFAULT_PROMPT = "Sign in to continue";
const toastOptions = { className: "text-base", duration: 2500 };

export type AuthGate = {
  /** Something that can write is signed in here (or nothing is needed): show the write controls. */
  signedIn: boolean;
  /**
   * Call before a write. True: send it, with `authHeaders`. False: the gate
   * opened the sign-in dialog, or said which role `action` needs.
   */
  ensureAllowed: (action: Action, message?: string) => boolean;
  /** The headers every write carries: the access code where it's the credential, else none (the session cookie goes by itself). */
  authHeaders: Record<string, string>;
  /** A write answered 401: the credential it went with has ended. Drops it and asks to sign in again. */
  handleUnauthorized: () => void;
};

/**
 * The write gate (#267). With the `accounts` toggle off it is the access code,
 * as it always was. With it on, a signed-in user writes with their account in
 * the league of the page (the URL), and the access code only in the legacy league
 * (writeAccess.ts has the rules).
 */
export function useAuthGate(defaultMessage?: string): AuthGate {
  const { token, openLogin, logout, isAuthEnabled } = useAuth();
  const account = useAccount();
  const leagueId = useLeagueId();
  const validToken = token && isAuthEnabled && !isTokenExpired(token) ? token : null;
  const state: WriteState = { accounts: account.enabled, codeRequired: isAuthEnabled, token: validToken, user: account.user, leagueId };

  const ensureAllowed = (action: Action, message?: string): boolean => {
    // A token past its expiry can't write: forget it, so the header shows Sign in.
    if (isAuthEnabled && token && !validToken) logout();
    const decision = decideWrite(state, action);
    if (decision.kind === "allowed") return true;
    if (decision.kind === "refused") {
      toast.info(decision.message, toastOptions);
      return false;
    }
    toast.info(message ?? defaultMessage ?? DEFAULT_PROMPT, toastOptions);
    if (decision.tab === "account") account.openAccountSignIn();
    else openLogin();
    return false;
  };

  const handleUnauthorized = (): void => {
    if (account.enabled && account.user && !sendsAccessCode(state)) account.sessionEnded();
    else logout({ promptLogin: true });
  };

  const signedIn =
    !isAuthEnabled || (account.enabled && Boolean(account.user)) || sendsAccessCode(state);

  return { signedIn, ensureAllowed, authHeaders: writeHeaders(state), handleUnauthorized };
}
