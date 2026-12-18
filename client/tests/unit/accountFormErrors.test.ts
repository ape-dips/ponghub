import { describe, expect, it } from "vitest";
import { AccountFormError, accountFormError } from "@/components/auth/authErrors";

// The account form puts the reason under the field at fault and focuses it
// (#298). Since #355 the form talks to Better Auth, which answers with an error
// code; this pins our copy and field for each code it sends (the codes are
// pinned in tests/integration/betterAuthEmail.test.ts and betterAuthSignUp.test.ts).

const error = (code: string | undefined, status: number, message = "Better Auth's own words") => ({ code, status, message });

describe("accountFormError", () => {
  it.each([
    ["a wrong email or password", error("INVALID_EMAIL_OR_PASSWORD", 401), "password", "Wrong email or password"],
    ["a malformed email at sign-in", error("INVALID_EMAIL", 400), "email", "Enter a valid email address"],
    ["a malformed email at sign-up", error("VALIDATION_ERROR", 400, "[body.email] Invalid email address"), "email", "Enter a valid email address"],
    ["an empty password at sign-up", error("VALIDATION_ERROR", 400, "[body.password] Too small"), "password", "Passwords need at least 8 characters"],
    ["a short password", error("PASSWORD_TOO_SHORT", 400), "password", "Passwords need at least 8 characters"],
    ["a long password", error("PASSWORD_TOO_LONG", 400), "password", "Passwords can be at most 128 characters"],
    ["a blank name", error("INVALID_NAME", 400, "Enter your name"), "name", "Enter your name"],
    ["a long name", error("INVALID_NAME", 400, "Names can be at most 60 characters"), "name", "Names can be at most 60 characters"],
    ["a wrong invite code", error("WRONG_INVITE_CODE", 400, "Wrong invite code"), "inviteCode", "Wrong invite code"],
  ])("%s goes under its field", (_, caught, field, message) => {
    const mapped = accountFormError(caught, "signUp");
    expect(mapped).toBeInstanceOf(AccountFormError);
    expect({ field: mapped.field, message: mapped.message }).toEqual({ field, message });
  });

  it.each([
    ["a malformed email when asking for a reset link", error("VALIDATION_ERROR", 400, "[body.email] Invalid email"), "requestReset", "email", "Enter a valid email address"],
    ["a short new password", error("PASSWORD_TOO_SHORT", 400), "resetPassword", "password", "Passwords need at least 8 characters"],
  ] as const)("%s goes under its field (#357)", (_, caught, action, field, message) => {
    const mapped = accountFormError(caught, action);
    expect({ field: mapped.field, message: mapped.message }).toEqual({ field, message });
  });

  // Changing the password (#358): the current one under its field, the new one under "password".
  const LEAKED = "This password is in a known data breach. Choose a different one.";
  it.each([
    ["a wrong current password", error("INVALID_PASSWORD", 400), "changePassword", "currentPassword", "Wrong password"],
    ["a short new password", error("PASSWORD_TOO_SHORT", 400), "changePassword", "password", "Passwords need at least 8 characters"],
    ["a leaked new password", error("PASSWORD_COMPROMISED", 400, LEAKED), "changePassword", "password", LEAKED],
    ["a leaked password at sign-up", error("PASSWORD_COMPROMISED", 400, LEAKED), "signUp", "password", LEAKED],
    ["a leaked password on reset", error("PASSWORD_COMPROMISED", 400, LEAKED), "resetPassword", "password", LEAKED],
  ] as const)("%s goes under its field (#358)", (_, caught, action, field, message) => {
    const mapped = accountFormError(caught, action);
    expect({ field: mapped.field, message: mapped.message }).toEqual({ field, message });
  });

  it.each([
    ["an unverified email", error("EMAIL_NOT_VERIFIED", 403), "signIn", "Verify your email first. A new link is on its way to your inbox."],
    ["too many wrong invite codes", error("TOO_MANY_INVITE_CODES", 429, "Too many wrong invite codes. Try again in 15 minutes."), "signUp", "Too many wrong invite codes. Try again in 15 minutes."],
    ["Better Auth's rate limit", error(undefined, 429, "Too many requests. Please try again later."), "signIn", "Too many attempts. Wait a few seconds and try again."],
    ["an unknown sign-in error", error("INTERNAL_SERVER_ERROR", 500), "signIn", "Could not sign in. Try again."],
    ["an unknown sign-up error", error(undefined, 500), "signUp", "Could not create the account. Try again."],
    ["a network failure", error(undefined, 0), "signUp", "Could not create the account. Try again."],
    ["too many reset links asked for", error(undefined, 429), "requestReset", "Too many links asked for. Wait a minute and try again."],
    ["an unknown error asking for a reset link", error(undefined, 500), "requestReset", "Could not send the link. Try again."],
    ["an unknown error saving a new password", error(undefined, 500), "resetPassword", "Could not save the password. Try again."],
    ["an account without a password", error("CREDENTIAL_ACCOUNT_NOT_FOUND", 400), "changePassword", "This account signs in without a password."],
    ["a session that has ended", error("UNAUTHORIZED", 401), "changePassword", "You are signed out. Sign in again to change your password."],
    ["too many password changes", error(undefined, 429), "changePassword", "Too many attempts. Wait a few seconds and try again."],
    ["Have I Been Pwned out of reach", error(undefined, 500), "changePassword", "Could not change the password. Try again."],
  ] as const)("%s belongs to the whole form", (_, caught, action, message) => {
    const mapped = accountFormError(caught, action);
    expect({ field: mapped.field, message: mapped.message }).toEqual({ field: null, message });
  });
});
