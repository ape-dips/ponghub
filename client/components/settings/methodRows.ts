import { MICROSOFT_REFUSED, PROVIDER_NAMES, SOCIAL_PROVIDERS, type SocialProvider } from "@/components/auth/socialSignIn";
import { SIGNED_IN_TOO_LONG_AGO } from "./settingsApi";

/**
 * Settings > Profile's sign-in methods (#361): which rows show and what each can
 * do, and the Better Auth endpoints behind them
 * (https://better-auth.com/docs/concepts/users-accounts): list-accounts lists
 * them, unlink-account disconnects one. Better Auth refuses the last one, and
 * wants a session signed in within the last day (the page knows from
 * /auth/me's freshUntil and asks to sign in again first, #438). Connecting a provider is
 * linkSocial (socialSignIn.ts); a password comes with the reset link, which adds
 * one to an account that has none.
 */

export type Method = "password" | SocialProvider;

/** Better Auth's account rows, as far as the page needs them: "credential" is the password. */
export type ListedMethod = { id: string; providerId: string };

/**
 * One row. `action`: what its button does; "keep" is a Disconnect that can't be
 * used, with `reason` saying why; null is no button (Microsoft, with its reason).
 */
export type MethodRow = {
  method: Method;
  name: string;
  /** Better Auth's id for the account row, which unlink-account takes; null when not connected. */
  accountId: string | null;
  action: "connect" | "disconnect" | "keep" | null;
  reason: string | null;
};

const PROVIDER_IDS: Record<Method, string> = { password: "credential", google: "google", microsoft: "microsoft", github: "github" };

const onlyWayIn = (method: Method) =>
  method === "password" ? "Your password is your only way to sign in, so it stays." : `${PROVIDER_NAMES[method]} is your only way to sign in, so it stays connected.`;

/** The rows: the password, then the providers in the sign-in dialog's order, each where it's offered or already connected. */
export function methodRows(listed: ListedMethod[], offered: readonly SocialProvider[]): MethodRow[] {
  const known = listed.filter((account) => (Object.values(PROVIDER_IDS) as string[]).includes(account.providerId));
  const methods: Method[] = ["password", ...SOCIAL_PROVIDERS];
  return methods.flatMap((method): MethodRow[] => {
    const accountId = known.find((account) => account.providerId === PROVIDER_IDS[method])?.id ?? null;
    const name = method === "password" ? "Password" : PROVIDER_NAMES[method];
    if (accountId) {
      const only = known.length === 1;
      return [{ method, name, accountId, action: only ? "keep" : "disconnect", reason: only ? onlyWayIn(method) : null }];
    }
    if (method !== "password" && !offered.includes(method)) return [];
    if (method === "microsoft") return [{ method, name, accountId, action: null, reason: MICROSOFT_REFUSED }];
    return [{ method, name, accountId, action: "connect", reason: null }];
  });
}

/** Better Auth found the session too old (SESSION_NOT_FRESH): the page asks to sign in again (#438). */
export class SessionNotFreshError extends Error {
  constructor() {
    super(SIGNED_IN_TOO_LONG_AGO);
  }
}

/** Our copy for Better Auth's refusals (design rubric §6: the page shows "Could not …" and this). */
const REASONS: Record<string, string> = {
  FAILED_TO_UNLINK_LAST_ACCOUNT: "It's your only way to sign in.",
  ACCOUNT_NOT_FOUND: "It's no longer connected. Reload the page.",
};
const SIGNED_OUT = "You are signed out. Sign in again.";

type ClientError = { code?: string; status: number } | null;

function reasonOf(error: NonNullable<ClientError>): Error {
  if (error.code === "SESSION_NOT_FRESH") return new SessionNotFreshError();
  if (error.code && error.code in REASONS) return new Error(REASONS[error.code]);
  return new Error(error.status === 401 ? SIGNED_OUT : "Try again.");
}

// Loaded on first use, like accountApi.ts: with the toggle off nothing calls it.
const betterAuth = async () => (await import("@/components/auth/authClient")).authClient;

/** The signed-in user's sign-in methods. */
export async function listSignInMethods(): Promise<ListedMethod[]> {
  const { data, error } = await (await betterAuth()).listAccounts();
  if (error) throw reasonOf(error);
  return (data ?? []).map(({ id, providerId }) => ({ id, providerId }));
}

/** Disconnects one of them by its account row's id. */
export async function disconnectSignInMethod(accountId: string): Promise<void> {
  const { error } = await (await betterAuth()).unlinkAccount({ accountId });
  if (error) throw reasonOf(error);
}
