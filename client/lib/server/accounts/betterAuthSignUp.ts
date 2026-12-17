import "server-only";

import { APIError } from "better-auth/api";
import { GroupRegistry } from "@/lib/server/groupRegistry";
import { GroupService } from "@/lib/server/groupService";
import { UserService, parseName } from "@/lib/server/accounts/users";
import { clientIp } from "@/lib/server/services/loginAttempts";
import { BadRequestError, TooManyRequestsError } from "@/lib/server/errors";
import type { AuthUser } from "@/lib/server/accounts/betterAuthUsers";

// What Better Auth's email sign-up does besides making the account (#355),
// called from its hooks in betterAuth.ts: our name rules, and the invite code
// the sign-up form sends next to the account. A wrong code is refused before the
// account is made and counted against the IP, with joining a league (#262); a
// right one joins that league once Better Auth has saved the user.

/** The sign-up body as these hooks read it. Better Auth passes on fields it doesn't know. */
type SignUpBody = Record<string, unknown> & { name?: unknown; inviteCode?: unknown };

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

/**
 * Before the account is made: refuses a blank or too long name, and a wrong
 * invite code (counted against the IP; a blank code is no code). Returns the
 * body with the name trimmed, for Better Auth to use instead.
 */
export async function checkSignUp(body: SignUpBody | undefined, request: Request | undefined): Promise<SignUpBody> {
  let name: string;
  try {
    name = parseName(body?.name);
  } catch (error) {
    asApiError(error, "INVALID_NAME");
  }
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

/**
 * After Better Auth saved a new user: their record in Redis (#354) and, with an
 * invite code, membership of that league with a player named after them (#332).
 * Only for a real new account: signing up with an email that has one makes no
 * user, so the existing account joins nothing. The code was checked a moment ago;
 * if the league changed it since, the account joins nothing.
 */
export async function setUpNewUser(user: AuthUser, body: SignUpBody | undefined): Promise<void> {
  const record = await new UserService().ensureBetterAuthUser(user);
  const code = inviteCodeIn(body);
  if (!code) return;
  const group = await new GroupRegistry().findByInviteCode(code);
  if (group) await new GroupService().join(record, group);
}
