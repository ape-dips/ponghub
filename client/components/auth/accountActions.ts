import type { AccountUser } from "./accountApi";

/**
 * What the account menu offers (#267), shared by the desktop dropdown and the
 * phone sheet. An account and the shared access code live side by side: the
 * code still writes in the legacy league (useAuthGate). The menu offers whichever
 * is missing, and Sign out ends both on this device, so there is one way to sign out.
 */
export type AccountAction = "signInEmail" | "enterCode" | "signOut" | "signOutEverywhere";

export const ACCOUNT_ACTION_LABELS: Record<AccountAction, string> = {
  signInEmail: "Sign in with email",
  enterCode: "Enter access code",
  signOut: "Sign out",
  signOutEverywhere: "Sign out everywhere",
};

export type AccountMenuState = {
  user: AccountUser | null;
  /** This browser holds a valid access-code token. */
  hasCode: boolean;
  /** The server asks for an access code at all (PONGHUB_SHARED_SECRET is set). */
  codeRequired: boolean;
};

/** The header shows the menu only once something is signed in; otherwise a plain Sign in button. */
export const isSignedIn = ({ user, hasCode }: AccountMenuState): boolean => Boolean(user) || hasCode;

/** The menu's actions in order. */
export function accountActions({ user, hasCode, codeRequired }: AccountMenuState): AccountAction[] {
  const actions: AccountAction[] = [];
  if (!user) actions.push("signInEmail");
  if (codeRequired && !hasCode) actions.push("enterCode");
  actions.push("signOut");
  if (user) actions.push("signOutEverywhere");
  return actions;
}

/** The menu trigger's text: the account's name, or what is signed in without one. */
export const accountLabel = ({ user }: AccountMenuState): string => user?.name ?? "Signed in";
