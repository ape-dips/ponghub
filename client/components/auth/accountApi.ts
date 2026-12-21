import { API_BASE_URL } from "@/lib/config";
import type { GroupRole } from "@/lib/permissions";
import { AccountFormError, LINK_NOT_SENT, accountFormError } from "./authErrors";
import { verifyCallback } from "./emailVerification";

/** A league the user belongs to, their role in it and, once linked, the league player they play as (#312). */
export type AccountMembership = { leagueId: string; name: string; role: GroupRole; playerId?: number };

/** What the account routes show of a user. `email` is null for accounts made with GitHub (#268). */
export type AccountUser = {
  id: string;
  name: string;
  email: string | null;
  siteAdmin: boolean;
  memberships: AccountMembership[];
};

/**
 * The browser side of the account routes. Sign-in, sign-up and sign-out go
 * through Better Auth's client (#355); the session (who is signed in, their
 * leagues) is our own route. The session lives in an HttpOnly cookie the server
 * sets, so nothing here touches localStorage. Each call resolves with the result
 * or throws an Error carrying the reason, for the form or the "Could not …"
 * toast (design rubric §6).
 */

const isMembership = (value: unknown): value is AccountMembership => {
  if (!value || typeof value !== "object") return false;
  const { leagueId, name, role, playerId } = value as Record<string, unknown>;
  const playerOk = playerId === undefined || (typeof playerId === "number" && Number.isInteger(playerId));
  return typeof leagueId === "string" && typeof name === "string" && (role === "admin" || role === "member") && playerOk;
};

/** The user from a `{ user }` body, or null when it holds none. Malformed memberships are left out. */
export function readUser(body: unknown): AccountUser | null {
  const user = body && typeof body === "object" ? (body as { user?: unknown }).user : null;
  if (!user || typeof user !== "object") return null;
  const { id, name, email, siteAdmin, memberships } = user as Record<string, unknown>;
  if (typeof id !== "string" || typeof name !== "string" || !(email === null || typeof email === "string")) return null;
  return {
    id,
    name,
    email,
    siteAdmin: siteAdmin === true,
    memberships: Array.isArray(memberships) ? memberships.filter(isMembership) : [],
  };
}

/** Who this browser is signed in as, or null. A failed request counts as signed out. */
export async function fetchSession(): Promise<AccountUser | null> {
  const response = await fetch(`${API_BASE_URL}/auth/session`, { cache: "no-store" });
  if (!response.ok) return null;
  return readUser(await response.json().catch(() => null));
}

/** Better Auth's client (#355), loaded on first use: with the toggle off nothing calls it. */
const betterAuth = async () => (await import("./authClient")).authClient;

/**
 * Signs in with Better Auth, then reads the session our routes show (leagues,
 * site admin). Throws an AccountFormError with our copy for the form.
 *
 * An email not verified yet gets a new link that returns to `returnTo` (#379),
 * asked for with Better Auth's sendVerificationEmail. Sign-in sends no link of
 * its own (sendOnSignIn is off): it would return to "/", and a callbackURL on
 * sign-in makes Better Auth's client navigate after every successful sign-in.
 */
export async function signInWithEmail(email: string, password: string, returnTo = "/"): Promise<AccountUser> {
  const client = await betterAuth();
  const { error } = await client.signIn.email({ email, password });
  if (error?.code === "EMAIL_NOT_VERIFIED") {
    const resent = await client.sendVerificationEmail({ email, callbackURL: verifyCallback(returnTo) });
    if (resent.error) throw LINK_NOT_SENT;
  }
  if (error) throw accountFormError(error, "signIn");
  const user = await fetchSession();
  if (!user) throw new AccountFormError("Could not sign in. Try again.", null);
  return user;
}

/**
 * Creates the account with Better Auth, which emails a link to verify it. The
 * link signs the user in and returns them to `returnTo`, marked (emailVerification.ts). An invite code joins
 * that league; a blank one is left out. Better Auth answers the same whether
 * the email has an account or not, so this tells nobody who has one.
 */
export async function createAccount(name: string, email: string, password: string, inviteCode = "", returnTo = "/"): Promise<void> {
  const code = inviteCode.trim();
  const { error } = await (await betterAuth()).signUp.email({
    name,
    email,
    password,
    callbackURL: verifyCallback(returnTo),
    ...(code ? { inviteCode: code } : {}),
  });
  if (error) throw accountFormError(error, "signUp");
}

/** The page a password reset link opens (#357), app/reset-password. */
export const RESET_PASSWORD_PATH = "/reset-password";

/**
 * Asks Better Auth to email a link to choose a new password (#357). It answers
 * the same whether the email has an account or not, so this tells nobody who
 * has one. The link opens RESET_PASSWORD_PATH with the token.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await (await betterAuth()).requestPasswordReset({ email: email.trim(), redirectTo: RESET_PASSWORD_PATH });
  if (error) throw accountFormError(error, "requestReset");
}

/**
 * Sets a new password with the token from the reset link. Better Auth ends every
 * session the user had (revokeSessionsOnPasswordReset). Answers "expired" for a
 * link that is used or too old; throws an AccountFormError for a password it refuses.
 */
export async function resetPassword(token: string, newPassword: string): Promise<"changed" | "expired"> {
  const { error } = await (await betterAuth()).resetPassword({ token, newPassword });
  if (!error) return "changed";
  if (error.code === "INVALID_TOKEN" || error.code === "USER_NOT_FOUND") return "expired";
  throw accountFormError(error, "resetPassword");
}

/**
 * Changes the signed-in user's password (#358). Every other session ends (the
 * server insists, whatever this sends) and this browser gets a new one, so it
 * stays signed in. Throws an AccountFormError with our copy for the form.
 */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const { error } = await (await betterAuth()).changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
  if (error) throw accountFormError(error, "changePassword");
}

/**
 * Ends this browser's session with Better Auth, or with `everywhere` every
 * session the user has. revoke-sessions answers 401 when the session has already
 * ended, which is as good as done.
 */
export async function signOutOfAccount(everywhere = false): Promise<void> {
  const client = await betterAuth();
  if (everywhere) {
    const { error } = await client.revokeSessions();
    if (error && error.status !== 401) throw new Error("Try again.");
  }
  const { error } = await client.signOut();
  if (error) throw new Error("Try again.");
}
