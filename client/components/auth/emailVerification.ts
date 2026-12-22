/**
 * The link in the verification email (#355, #379). Better Auth's verify-email
 * returns to the `callbackURL` it was sent with, adding `error=<code>` when the
 * link is expired or broken (https://better-auth.com/docs/concepts/email). The
 * dialog sends its own page, marked `verify=email`, so AccountProvider can tell
 * a return from the link apart from any other visit, say how it went, and take
 * the mark out of the address again (as githubSignIn.ts does for GitHub).
 */

const MARK = "verify";
const VALUE = "email";

/** Where the verification link returns to: `returnTo`, marked. */
export function verifyCallback(returnTo: string): string {
  return `${returnTo}${returnTo.includes("?") ? "&" : "?"}${MARK}=${VALUE}`;
}

/** Better Auth's codes (better-auth/dist/api/routes/email-verification.mjs). */
const EXPIRED = "TOKEN_EXPIRED";
const NO_USER = "USER_NOT_FOUND";

const NEW_LINK = "Sign in with your email and password to get a new one.";

/**
 * What the sign-in dialog says first when it opens by itself (back from the link,
 * or signing in again, #438), the form it opens on, and the email it starts with.
 */
export type VerifyNotice = { text: string; mode: "signin" | "create"; email?: string };

export const VERIFY_NOTICES = {
  expired: { text: `Your verification link has expired. ${NEW_LINK}`, mode: "signin" },
  broken: { text: `Your verification link doesn't work. ${NEW_LINK}`, mode: "signin" },
  noAccount: { text: "Your verification link is for an account that no longer exists. Create an account to start again.", mode: "create" },
  // A link opened before, or in another browser: verified, but not signed in here.
  signIn: { text: "Your email is verified. Sign in with your email and password.", mode: "signin" },
} as const satisfies Record<string, VerifyNotice>;

export type VerifyReturn = { outcome: "done"; href: string } | { outcome: "failed"; notice: VerifyNotice; href: string };

/** How the verification link went, if `href` is where it returned to, and the address without its marks. */
export function verifyReturn(href: string): VerifyReturn | null {
  const url = new URL(href);
  if (url.searchParams.get(MARK) !== VALUE) return null;
  const code = url.searchParams.get("error");
  for (const param of [MARK, "error"]) url.searchParams.delete(param);
  const back = `${url.pathname}${url.search}${url.hash}`;
  if (!code) return { outcome: "done", href: back };
  const notice = code === EXPIRED ? VERIFY_NOTICES.expired : code === NO_USER ? VERIFY_NOTICES.noAccount : VERIFY_NOTICES.broken;
  return { outcome: "failed", notice, href: back };
}
