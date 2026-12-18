import type { AccountField } from "./formErrors";

// Better Auth's answers as the account form shows them (#355). Better Auth sends
// an error code and its own English message; the form shows our copy (design
// rubric §5, §6) under the field at fault (#298). Codes our sign-up hooks send
// (lib/server/accounts/betterAuthSignUp.ts) carry our copy already.

/** What Better Auth's client returns as `error`. `status` 0: the request never got an answer. */
export type BetterAuthError = { code?: string; message?: string; status: number };

/** A reason for the account form: under `field`, or above the buttons when null. */
export class AccountFormError extends Error {
  constructor(
    message: string,
    readonly field: AccountField | null,
    /** Better Auth's code, for callers that act on it (an unverified email, #379). */
    readonly code?: string,
  ) {
    super(message);
    this.name = "AccountFormError";
  }
}

const VALID_EMAIL = "Enter a valid email address";
const PASSWORD_TOO_SHORT = "Passwords need at least 8 characters";

/** Our copy for Better Auth's own codes. */
const COPY: Record<string, [AccountField | null, string]> = {
  INVALID_EMAIL_OR_PASSWORD: ["password", "Wrong email or password"],
  INVALID_EMAIL: ["email", VALID_EMAIL],
  PASSWORD_TOO_SHORT: ["password", PASSWORD_TOO_SHORT],
  PASSWORD_TOO_LONG: ["password", "Passwords can be at most 128 characters"],
  // signInWithEmail has asked for a new link (#379).
  EMAIL_NOT_VERIFIED: [null, "Verify your email first. A new link is on its way to your inbox."],
  // Changing the password (#358).
  INVALID_PASSWORD: ["currentPassword", "Wrong password"],
  CREDENTIAL_ACCOUNT_NOT_FOUND: [null, "This account signs in without a password."],
};

/**
 * Codes whose message is our copy: our sign-up hooks' (betterAuthSignUp.ts), and
 * the leaked-password check's, whose message betterAuth.ts sets (#358).
 */
const OUR_CODES: Record<string, AccountField | null> = {
  INVALID_NAME: "name",
  WRONG_INVITE_CODE: "inviteCode",
  TOO_MANY_INVITE_CODES: null,
  PASSWORD_COMPROMISED: "password",
};

/** A body Better Auth refused before its own checks: "[body.email] Invalid email address". */
const VALIDATION_COPY: Record<string, [AccountField, string]> = {
  email: ["email", VALID_EMAIL],
  password: ["password", PASSWORD_TOO_SHORT],
  name: ["name", "Enter your name"],
};

const FALLBACK = {
  signIn: "Could not sign in. Try again.",
  signUp: "Could not create the account. Try again.",
  // Forgot password (#357): asking for the link, and saving the new password.
  requestReset: "Could not send the link. Try again.",
  resetPassword: "Could not save the password. Try again.",
  // Settings > Privacy (#358).
  changePassword: "Could not change the password. Try again.",
};

export type AccountAction = keyof typeof FALLBACK;

/**
 * Better Auth's own limits per IP: a few attempts per 10 seconds, the reset
 * email 3 a minute (lib/server/accounts/betterAuth.ts).
 */
const TOO_MANY: Record<AccountAction, string> = {
  signIn: "Too many attempts. Wait a few seconds and try again.",
  signUp: "Too many attempts. Wait a few seconds and try again.",
  requestReset: "Too many links asked for. Wait a minute and try again.",
  resetPassword: "Too many attempts. Wait a few seconds and try again.",
  changePassword: "Too many attempts. Wait a few seconds and try again.",
};

/** A session that ended (signed out elsewhere) while the form was open. */
const SIGNED_OUT: Partial<Record<AccountAction, string>> = {
  changePassword: "You are signed out. Sign in again to change your password.",
};

/** An unverified sign-in whose new verification link couldn't be sent (Better Auth allows 3 a minute). */
export const LINK_NOT_SENT = new AccountFormError(
  "Verify your email first. Could not send a new link: wait a minute and sign in again.",
  null,
  "EMAIL_NOT_VERIFIED",
);

export function accountFormError(error: BetterAuthError, action: AccountAction): AccountFormError {
  const code = error.code ?? "";
  if (code in COPY) return new AccountFormError(COPY[code][1], COPY[code][0], code);
  if (code in OUR_CODES && error.message) return new AccountFormError(error.message, OUR_CODES[code]);
  if (code === "VALIDATION_ERROR") {
    const field = /^\[body\.(\w+)\]/.exec(error.message ?? "")?.[1];
    if (field && field in VALIDATION_COPY) return new AccountFormError(VALIDATION_COPY[field][1], VALIDATION_COPY[field][0]);
  }
  if (error.status === 429) return new AccountFormError(TOO_MANY[action], null);
  if (error.status === 401 && SIGNED_OUT[action]) return new AccountFormError(SIGNED_OUT[action], null);
  return new AccountFormError(FALLBACK[action], null);
}
