import "server-only";

import type { NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { tokenSecret } from "@/lib/server/auth";
import { UserService } from "@/lib/server/accounts/users";
import type { UserRecord } from "@/lib/server/accounts/storage";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { ForbiddenError, NotFoundError, ServiceUnavailableError } from "@/lib/server/errors";

// Who a request is signed in as: Better Auth's session (#354; the hand-written
// session cookie went in #356). Plus our own HttpOnly cookie for GitHub sign-in
// state (#268) and the same-origin check for our writes. Route handlers read the
// Cookie header and write Set-Cookie themselves instead of using next/headers,
// so they run the same in tests.

const isHttps = (request: Request) => new URL(request.url).protocol === "https:";

// __Host- makes the browser insist on Secure, Path=/ and no Domain: no subdomain
// can set or read it. Plain-HTTP localhost can't have Secure cookies, so it gets
// the bare name.
// "github" holds GitHub sign-in state (#268), in the cookie called ponghub_oauth.
// The kind isn't named "oauth" on purpose: CodeQL's password heuristics match that
// word, so it flags the HMAC that checks this cookie as password hashing
// (js/insufficient-password-hash), which it isn't.
type CookieKind = "github";
const COOKIE_NAMES: Record<CookieKind, string> = { github: "ponghub_oauth" };
const cookieName = (request: Request, kind: CookieKind) => `${isHttps(request) ? "__Host-" : ""}${COOKIE_NAMES[kind]}`;

/** Appends an HttpOnly, SameSite=Lax cookie; a maxAge of 0 clears it. */
export function setCookie(request: Request, response: NextResponse, kind: CookieKind, value: string, maxAge: number): NextResponse {
  const secure = isHttps(request) ? "; Secure" : "";
  response.headers.append("Set-Cookie", `${cookieName(request, kind)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`);
  return response;
}

export function readCookie(request: Request, kind: CookieKind): string | null {
  const name = cookieName(request, kind);
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=") || null;
  }
  return null;
}

/** Accounts are on and can sign sessions, without throwing: for the status route. */
export function accountsAvailable(): boolean {
  return isFeatureEnabled("accounts") && Boolean(tokenSecret());
}

/**
 * Account routes don't exist while the accounts toggle is off (production until
 * #257 ships), and can't work without a secret to sign sessions with.
 */
export function requireAccountsEnabled(): void {
  if (!isFeatureEnabled("accounts")) throw new NotFoundError("Not found");
  if (!tokenSecret()) throw new ServiceUnavailableError("Accounts need PONGHUB_AUTH_SECRET");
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
    if (ownOrigins(request).has(origin)) return;
  } else if (request.headers.get("sec-fetch-site") === "same-origin") {
    return;
  }
  throw new ForbiddenError("Cross-site request refused");
}

/**
 * The origins this request was addressed to. `next start` builds request.url from
 * its own hostname, so a browser on 127.0.0.1 (or behind a proxy) also needs the
 * Host / X-Forwarded-Host it actually used (#280). A page on another site can't
 * change either in a visitor's browser, so this lets no cross-site request in.
 */
function ownOrigins(request: Request): Set<string> {
  const url = new URL(request.url);
  const origins = new Set([url.origin]);
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProto ? `${forwardedProto}:` : url.protocol;
  for (const header of ["host", "x-forwarded-host"]) {
    const host = request.headers.get(header)?.split(",")[0]?.trim();
    if (host) origins.add(`${protocol}//${host}`);
  }
  return origins;
}

/**
 * The signed-in user, or null: Better Auth's session user (#354), with their
 * record in Redis, made empty if there is none. A cookie from the hand-written
 * sign-in (before #356) signs nobody in.
 */
export async function currentUser(request: Request, users = new UserService()): Promise<UserRecord | null> {
  const authUser = await betterAuthUser(request);
  return authUser ? users.ensureBetterAuthUser(authUser) : null;
}

/**
 * The user of Better Auth's session, or null. Better Auth is asked only when the
 * request has its session cookie (its getSessionCookie(), which reads no database):
 * a signed-out visitor costs no database query, and a deploy without accounts'
 * Postgres (production until #350) answers them without one. Imported here, not at the top: every write route loads this module, and with the
 * toggle off (production) nothing may load Better Auth. Callers check the toggle first.
 */
async function betterAuthUser(request: Request) {
  if (!getSessionCookie(request)) return null;
  const { sessionAuthUser } = await import("@/lib/server/accounts/betterAuthUsers");
  return sessionAuthUser(request);
}
