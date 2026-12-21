import "server-only";

import { APIError, getOAuthState } from "better-auth/api";
import { GroupRegistry } from "@/lib/server/groupRegistry";
import { GroupService } from "@/lib/server/groupService";
import { UserService, parseName } from "@/lib/server/accounts/users";
import { clientIp } from "@/lib/server/services/loginAttempts";
import { BadRequestError, TooManyRequestsError } from "@/lib/server/errors";
import type { AuthUser } from "@/lib/server/accounts/betterAuthUsers";

// What Better Auth's sign-up does besides making the account (#355), called
// from its hooks in betterAuth.ts: our name rules, and the invite code Create
// account sends. At email sign-up the code comes next to the account: a wrong one
// is refused before the account is made and counted against the IP, with joining
// a league (#262); a right one joins that league once Better Auth has saved the
// user. With GitHub (#393) it comes through the OAuth state (`additionalData`),
// and GitHub has made the account by the time it's read: a wrong code is counted
// the same way and joins nothing, and the dialog says so on the way back.

/** The sign-up body as these hooks read it. Better Auth passes on fields it doesn't know. */
type SignUpBody = Record<string, unknown> & { name?: unknown; password?: unknown; inviteCode?: unknown };

const inviteCodeIn = (body: SignUpBody | undefined) => (typeof body?.inviteCode === "string" ? body.inviteCode.trim() : "");

/** Our errors as Better Auth's, with a code the dialog maps to its copy. */
function asApiError(error: unknown, code: string): never {
  if (error instanceof TooManyRequestsError) {
    throw new APIError("TOO_MANY_REQUESTS", { code: "TOO_MANY_INVITE_CODES", message: error.message }, {
      "Retry-After": String(error.retryAfterSeconds),
    });
  }
  if (error instanceof BadRequestError) throw new APIError("BAD_REQUEST", { code, message: error.message });
  throw error;
}

/** Better Auth's own password limits (`ctx.context.password.config`). */
export type PasswordLimits = { minPasswordLength: number; maxPasswordLength: number };

/**
 * Better Auth checks the password's length only after this hook, so a short
 * password with a wrong code would be told the code is wrong first, and the
 * code counted against the IP for a sign-up that fails anyway. Same codes as Better Auth's.
 */
function checkPassword(password: unknown, { minPasswordLength, maxPasswordLength }: PasswordLimits) {
  if (typeof password !== "string") return; // Better Auth's own validation answers this.
  if (password.length < minPasswordLength) {
    throw new APIError("BAD_REQUEST", { code: "PASSWORD_TOO_SHORT", message: "Password too short" });
  }
  if (password.length > maxPasswordLength) {
    throw new APIError("BAD_REQUEST", { code: "PASSWORD_TOO_LONG", message: "Password too long" });
  }
}

/**
 * Before the account is made: refuses a blank or too long name, a password
 * outside Better Auth's limits, and then a wrong invite code (counted against
 * the IP; a blank code is no code). Returns the body with the name trimmed, for
 * Better Auth to use instead.
 */
export async function checkSignUp(
  body: SignUpBody | undefined,
  request: Request | undefined,
  limits: PasswordLimits,
): Promise<SignUpBody> {
  let name: string;
  try {
    name = parseName(body?.name);
  } catch (error) {
    asApiError(error, "INVALID_NAME");
  }
  checkPassword(body?.password, limits);
  const code = inviteCodeIn(body);
  if (code) {
    try {
      await new GroupService().checkInviteCode(code, request ? clientIp(request) : "unknown");
    } catch (error) {
      asApiError(error, "WRONG_INVITE_CODE");
    }
  }
  return { ...body, name };
}

/** Where a new user's invite code came from: checked already (email sign-up), or not yet (GitHub). */
export type NewUserInvite = { code: string; checked: true } | { code: string; checked: false; request: Request | undefined };

/**
 * The invite code of the sign-up that made this user: the email sign-up's body,
 * or what the dialog sent through GitHub's OAuth state (read in Better Auth's
 * callback, `/callback/:id`). Better Auth's docs call
 * that client data, so it's checked like any typed code. A blank code is none.
 */
export async function newUserInvite(ctx: { path?: string; body?: unknown; request?: Request } | null | undefined): Promise<NewUserInvite | null> {
  if (ctx?.path === "/sign-up/email") {
    const code = inviteCodeIn(ctx.body as SignUpBody | undefined);
    return code ? { code, checked: true } : null;
  }
  // Only an OAuth callback has OAuth state; anywhere else getOAuthState() throws.
  if (!ctx?.path?.startsWith("/callback/")) return null;
  const code = inviteCodeIn((await getOAuthState()) ?? undefined);
  return code ? { code, checked: false, request: ctx.request } : null;
}

/** The league a GitHub sign-up's code joins, counting a wrong one against the IP; null for a wrong code or a blocked IP. */
async function checkedLeague(invite: NewUserInvite) {
  if (invite.checked) return new GroupRegistry().findByInviteCode(invite.code);
  try {
    return await new GroupService().checkInviteCode(invite.code, invite.request ? clientIp(invite.request) : "unknown");
  } catch (error) {
    if (error instanceof BadRequestError || error instanceof TooManyRequestsError) return null;
    throw error;
  }
}

/**
 * After Better Auth saved a new user: their record in Redis (#354) and, with an
 * invite code, membership of that league with a player named after them (#332).
 * Only for a real new account: signing up with an email that has one, or GitHub
 * signing in to an account that exists, makes no user, so that account joins
 * nothing and the code isn't looked at. An email sign-up's code was checked a
 * moment ago; if the league changed it since, the account joins nothing.
 */
export async function setUpNewUser(user: AuthUser, invite: NewUserInvite | null): Promise<void> {
  const record = await new UserService().ensureBetterAuthUser(user);
  if (!invite) return;
  const group = await checkedLeague(invite);
  if (group) await new GroupService().join(record, group);
}
