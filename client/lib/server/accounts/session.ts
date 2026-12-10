import "server-only";

import type { NextResponse } from "next/server";
import { SESSION_TTL_SECONDS, tokenSecret } from "@/lib/server/auth";
import { issueSessionToken, readSessionToken } from "@/lib/server/accounts/tokens";
import { UserService } from "@/lib/server/accounts/users";
import type { UserRecord } from "@/lib/server/accounts/storage";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { ForbiddenError, NotFoundError, ServiceUnavailableError } from "@/lib/server/errors";

// The browser session (#257): a v2 token in an HttpOnly cookie, so page scripts
// can't read it. Route handlers read the Cookie header and write Set-Cookie
// themselves instead of using next/headers, so they run the same in tests.

const isHttps = (request: Request) => new URL(request.url).protocol === "https:";

// __Host- makes the browser insist on Secure, Path=/ and no Domain: no subdomain
// can set or read it. Plain-HTTP localhost can't have Secure cookies, so it gets
// the bare name.
const cookieName = (request: Request) => (isHttps(request) ? "__Host-ponghub_session" : "ponghub_session");

function cookie(request: Request, value: string, maxAge: number): string {
  const secure = isHttps(request) ? "; Secure" : "";
  return `${cookieName(request)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

/**
 * Account routes don't exist while the accounts toggle is off (production until
 * #257 ships), and can't work without a secret to sign sessions with.
 */
export function requireAccountsEnabled(): void {
  if (!isFeatureEnabled("accounts")) throw new NotFoundError("Not found");
  if (!tokenSecret()) throw new ServiceUnavailableError("Accounts need PONGHUB_AUTH_SECRET or PONGHUB_SHARED_SECRET");
}

/**
 * Refuses requests from other sites. SameSite=Lax already keeps the cookie off
 * cross-site POSTs; this also stops a page elsewhere signing a visitor into an
 * account of its own, or out of theirs. Browsers send Origin on every POST,
 * or at least Sec-Fetch-Site.
 */
export function requireSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (origin) {
    if (origin === new URL(request.url).origin) return;
  } else if (request.headers.get("sec-fetch-site") === "same-origin") {
    return;
  }
  throw new ForbiddenError("Cross-site request refused");
}

export function setSessionCookie(request: Request, response: NextResponse, user: UserRecord): NextResponse {
  const token = issueSessionToken({ userId: user.id, tokenVersion: user.tokenVersion });
  response.headers.append("Set-Cookie", cookie(request, token, SESSION_TTL_SECONDS));
  return response;
}

export function clearSessionCookie(request: Request, response: NextResponse): NextResponse {
  response.headers.append("Set-Cookie", cookie(request, "", 0));
  return response;
}

function sessionToken(request: Request): string | null {
  const name = cookieName(request);
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=") || null;
  }
  return null;
}

/** The signed-in user, or null: no cookie, a bad or expired token, or one from before "sign out everywhere". */
export async function currentUser(request: Request, users = new UserService()): Promise<UserRecord | null> {
  const token = sessionToken(request);
  const claims = token ? readSessionToken(token) : null;
  if (!claims) return null;
  const user = await users.findUser(claims.userId);
  return user && user.tokenVersion === claims.tokenVersion ? user : null;
}
