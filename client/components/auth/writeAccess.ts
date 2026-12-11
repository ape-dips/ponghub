import { LEGACY_SLUG } from "@/lib/groupPaths";
import { levelAllows, refusalMessage, type Action, type Level } from "@/lib/permissions";
import type { AccountUser } from "./accountApi";
import type { SignInTab } from "./AccountContext";

// What a write does before it's sent (#267), as a pure function for useAuthGate.
//
// Toggle off: the access code, as it always was. Toggle on: a signed-in user's
// writes go with the session cookie, which the browser sends by itself; the
// access code only ever goes to the office group, where it acts as an admin
// (lib/server/accounts/permissions.ts). Everywhere else it gets 403, so it's
// never sent there, and the gate asks for an account instead.

export const AUTH_HEADER_NAME = "X-Ponghub-Token";

export type WriteState = {
  /** The `accounts` toggle. */
  accounts: boolean;
  /** The server asks for credentials at all (PONGHUB_SHARED_SECRET is set). */
  codeRequired: boolean;
  /** A valid access-code token on this device, or null. */
  token: string | null;
  /** The signed-in account, or null. */
  user: AccountUser | null;
  /** The group of the page, from the URL; null on the old URLs (the office group). */
  slug: string | null;
};

export type WriteDecision =
  | { kind: "allowed" }
  /** Nothing that could write is signed in: open the sign-in dialog on this tab. */
  | { kind: "signIn"; tab: SignInTab }
  /** Signed in, but without the role the action needs. */
  | { kind: "refused"; message: string };

/** Whether the access code can write on pages of group `slug`: only the office group's. */
export const codeWorksIn = (slug: string | null): boolean => slug === null || slug === LEGACY_SLUG;

/** The user's level in group `slug` (null: the office group): site admin, their role there, or none. */
export function levelIn(user: AccountUser, slug: string | null): Level | null {
  if (user.siteAdmin) return "siteAdmin";
  const target = slug ?? LEGACY_SLUG;
  return user.memberships.find((m) => m.slug === target)?.role ?? null;
}

/** Whether writes go with the access code rather than the session cookie. */
export const sendsAccessCode = ({ accounts, codeRequired, token, slug }: WriteState): boolean => {
  if (!codeRequired || !token) return false;
  if (!accounts) return true;
  // In the office group the code is an admin, so it's at least as strong as any role there.
  return codeWorksIn(slug);
};

export function decideWrite(state: WriteState, action: Action): WriteDecision {
  // No shared code on the server: writes were open before accounts; the server decides.
  if (!state.codeRequired) return { kind: "allowed" };
  if (sendsAccessCode(state)) return { kind: "allowed" };
  if (state.accounts && state.user) {
    return levelAllows(levelIn(state.user, state.slug), action)
      ? { kind: "allowed" }
      : { kind: "refused", message: refusalMessage(action) };
  }
  return { kind: "signIn", tab: !state.accounts || codeWorksIn(state.slug) ? "code" : "account" };
}

/** The headers a write carries: the access code when it's the credential, else none (the cookie goes by itself). */
export function writeHeaders(state: WriteState): Record<string, string> {
  return sendsAccessCode(state) && state.token ? { [AUTH_HEADER_NAME]: state.token } : {};
}
