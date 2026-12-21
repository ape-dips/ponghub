// A browser for Better Auth's endpoints (#353) under /backend/auth: the same
// cookie jar as accounts.ts, on the app's own origin (BETTER_AUTH_URL in
// vitest.config.ts), which Better Auth trusts. HTTP only, like the rest of the
// harness. Better Auth needs its tables: call migrateAuthDatabase() in beforeAll.
import { APP_ORIGIN, browser } from "./accounts";
import { testPassword } from "../../fixtures/passwords";

export { APP_ORIGIN };

export type EmailAccount = { email: string; password: string; name: string };

// The database lasts for the whole test file, so every test signs up its own Kari.
let count = 0;
export function newKari(): EmailAccount {
  count += 1;
  return { email: `kari${count}@nordlys.test`, password: testPassword(), name: "Kari" };
}

export type BetterAuthUser = { id: string; email: string; name: string; emailVerified: boolean };
export type SessionBody = { user: BetterAuthUser; session: { id: string; userId: string } } | null;
export type SignUpBody = { token: string | null; user: BetterAuthUser };
export type ErrorBody = { code: string; message: string };

/**
 * `ip`: Vercel's client IP header, which Better Auth's rate limits read.
 * `realIp`: the X-Real-IP our own limits read (wrong invite codes), as accounts.ts sends.
 */
type Options = { account?: EmailAccount; origin?: string; ip?: string; realIp?: string };
/** What sign-up takes besides the account: an invite code (#355), where the verification link returns to. */
type SignUpExtras = { inviteCode?: unknown; callbackURL?: string };

/** A browser that signs up and in as `account` unless told otherwise. */
export function emailBrowser({ account = newKari(), origin = APP_ORIGIN, ip, realIp }: Options = {}) {
  const page = browser({ origin, ...(realIp ? { ip: realIp } : {}) });
  // Vercel's client IP header, which Better Auth's rate limits read. None: a local server.
  const headers: Record<string, string> = ip ? { "x-vercel-forwarded-for": ip } : {};

  return {
    send: page.send,
    account,
    setCookie: page.setCookie,
    signUp: <T = SignUpBody>(changes: Partial<EmailAccount> & SignUpExtras = {}) =>
      page.send<T>("POST", "/backend/auth/sign-up/email", { ...account, ...changes }, headers),
    signIn: <T = SignUpBody>(email = account.email, password = account.password) =>
      page.send<T>("POST", "/backend/auth/sign-in/email", { email, password }, headers),
    /** Asks for a new verification link (#379), as the dialog does after an unverified sign-in. */
    resendVerification: <T = { status: boolean }>(callbackURL: string, email = account.email) =>
      page.send<T>("POST", "/backend/auth/send-verification-email", { email, callbackURL }, headers),
    signOut: () => page.send("POST", "/backend/auth/sign-out", {}, headers),
    /** Asks for a password reset link (#357), which returns to `redirectTo`. */
    requestPasswordReset: <T = { status: boolean; message: string }>(email = account.email, redirectTo = "/reset-password") =>
      page.send<T>("POST", "/backend/auth/request-password-reset", { email, redirectTo }, headers),
    /** Sets a new password with the token from the reset link. */
    resetPassword: <T = { status: boolean }>(token: string, newPassword: string) =>
      page.send<T>("POST", "/backend/auth/reset-password", { token, newPassword }, headers),
    /** Changes the signed-in user's password (#358). The server always ends their other sessions. */
    changePassword: <T = { token: string | null }>(currentPassword: string, newPassword: string, extras: { revokeOtherSessions?: boolean } = {}) =>
      page.send<T>("POST", "/backend/auth/change-password", { currentPassword, newPassword, ...extras }, headers),
    /** Ends every session the user has, this one too: Sign out everywhere. */
    revokeSessions: () => page.send<{ status: boolean }>("POST", "/backend/auth/revoke-sessions", {}, headers),
    session: () => page.send<SessionBody>("GET", "/backend/auth/get-session", undefined, headers),
    /** Opens a link from an email, as the user would. */
    open: (link: string) => page.send("GET", link, undefined, headers),
    /** Better Auth's session cookie's `name=value`, or null when signed out. */
    cookieValue(): string | null {
      return page.held(/session_token$/);
    },
  };
}
