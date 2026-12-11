import "server-only";

import crypto from "node:crypto";
import { ServerError } from "@/lib/server/errors";
import { SESSION_TTL_SECONDS, tokenSecret } from "@/lib/server/auth";

// v2 session tokens (#257) and GitHub sign-in state (#268):
// base64url(JSON payload).base64url(HMAC-SHA256).
// HMAC is symmetric, so it stays safe against quantum computers; don't swap it
// for RSA or ECDSA signatures. Each purpose signs with its own key, derived
// with HKDF, so a token made for one purpose (or a v1 shared-code token) is
// never accepted as another.

export type SessionClaims = {
  userId: string;
  /** Must equal the user's current token version, so bumping it signs out every session. */
  tokenVersion: number;
  /** Unix seconds. */
  issuedAt: number;
  /** Unix seconds. */
  expiresAt: number;
};

/** What GitHub sign-in keeps in its cookie between start and callback (#268). */
export type OAuthState = {
  state: string;
  /** The PKCE code verifier. */
  verifier: string;
  returnTo: string;
  /** Set when a signed-in user is linking GitHub to their account. */
  linkUserId: string | null;
};

type Purpose = "session-v2" | "oauth-state";

/**
 * GitHub's codes expire after 10 minutes, so the state cookie does too. Not named
 * after OAuth: CodeQL's password heuristics match that word (see session.ts).
 */
export const STATE_COOKIE_TTL_SECONDS = 600;

const HKDF_SALT = "ponghub-tokens";

function keyFor(purpose: Purpose): Buffer | null {
  const secret = tokenSecret();
  if (!secret) return null;
  return Buffer.from(crypto.hkdfSync("sha256", secret, HKDF_SALT, purpose, 32));
}

const sign = (key: Buffer, payload: string) => crypto.createHmac("sha256", key).update(payload).digest("base64url");

const validUserId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 200;
const validVersion = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const shortString = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;
const unexpired = (exp: unknown, now: number): exp is number => typeof exp === "number" && exp > Math.floor(now / 1000);

function seal(purpose: Purpose, payload: Record<string, unknown>): string {
  const key = keyFor(purpose);
  if (!key) throw new ServerError("Set PONGHUB_AUTH_SECRET to sign session tokens");
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(key, encoded)}`;
}

/** The payload if the signature is ours for `purpose`, otherwise null. Expiry is the caller's to check. */
function unseal(purpose: Purpose, token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [encoded, signature] = parts;
  const key = keyFor(purpose);
  if (!key) return null;

  const provided = Buffer.from(signature);
  const expected = Buffer.from(sign(key, encoded));
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return null;

  try {
    const payload: unknown = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    return payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function issueSessionToken(
  { userId, tokenVersion }: { userId: string; tokenVersion: number },
  now: number = Date.now(),
): string {
  if (!validUserId(userId) || !validVersion(tokenVersion)) throw new ServerError("Invalid session claims");
  const iat = Math.floor(now / 1000);
  return seal("session-v2", { v: 2, type: "session", sub: userId, ver: tokenVersion, iat, exp: iat + SESSION_TTL_SECONDS });
}

/** The token's claims if its signature is ours and it hasn't expired, otherwise null. */
export function readSessionToken(token: string, now: number = Date.now()): SessionClaims | null {
  const payload = unseal("session-v2", token);
  if (!payload) return null;
  const { v, type, sub, ver, iat, exp } = payload;
  if (v !== 2 || type !== "session" || !validUserId(sub) || !validVersion(ver)) return null;
  if (typeof iat !== "number" || !unexpired(exp, now)) return null;
  return { userId: sub, tokenVersion: ver, issuedAt: iat, expiresAt: exp };
}

export function issueOAuthState(
  { state, verifier, returnTo, linkUserId = null }: Omit<OAuthState, "linkUserId"> & { linkUserId?: string | null },
  now: number = Date.now(),
): string {
  const exp = Math.floor(now / 1000) + STATE_COOKIE_TTL_SECONDS;
  return seal("oauth-state", { v: 1, type: "oauth-state", state, verifier, returnTo, link: linkUserId, exp });
}

/** The state cookie's contents if we signed it and it's under 10 minutes old, otherwise null. */
export function readOAuthState(token: string, now: number = Date.now()): OAuthState | null {
  const payload = unseal("oauth-state", token);
  if (!payload) return null;
  const { v, type, state, verifier, returnTo, link, exp } = payload;
  if (v !== 1 || type !== "oauth-state" || !unexpired(exp, now)) return null;
  if (!shortString(state, 200) || !shortString(verifier, 200) || !shortString(returnTo, 2000)) return null;
  if (link !== null && !validUserId(link)) return null;
  return { state, verifier, returnTo, linkUserId: link };
}
