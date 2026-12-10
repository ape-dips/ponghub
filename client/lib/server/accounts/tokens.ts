import "server-only";

import crypto from "node:crypto";
import { ServerError } from "@/lib/server/errors";
import { SESSION_TTL_SECONDS, tokenSecret } from "@/lib/server/auth";

// v2 session tokens (#257): base64url(JSON payload).base64url(HMAC-SHA256).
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

type Purpose = "session-v2";

const HKDF_SALT = "ponghub-tokens";

function keyFor(purpose: Purpose): Buffer | null {
  const secret = tokenSecret();
  if (!secret) return null;
  return Buffer.from(crypto.hkdfSync("sha256", secret, HKDF_SALT, purpose, 32));
}

const sign = (key: Buffer, payload: string) => crypto.createHmac("sha256", key).update(payload).digest("base64url");

const validUserId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 200;
const validVersion = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

export function issueSessionToken(
  { userId, tokenVersion }: { userId: string; tokenVersion: number },
  now: number = Date.now(),
): string {
  if (!validUserId(userId) || !validVersion(tokenVersion)) throw new ServerError("Invalid session claims");
  const key = keyFor("session-v2");
  if (!key) throw new ServerError("Set PONGHUB_AUTH_SECRET to sign session tokens");
  const iat = Math.floor(now / 1000);
  const payload = { v: 2, type: "session", sub: userId, ver: tokenVersion, iat, exp: iat + SESSION_TTL_SECONDS };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(key, encoded)}`;
}

/** The token's claims if its signature is ours and it hasn't expired, otherwise null. */
export function readSessionToken(token: string, now: number = Date.now()): SessionClaims | null {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [encoded, signature] = parts;
  const key = keyFor("session-v2");
  if (!key) return null;

  const provided = Buffer.from(signature);
  const expected = Buffer.from(sign(key, encoded));
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return null;

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const { v, type, sub, ver, iat, exp } = payload ?? {};
  if (v !== 2 || type !== "session" || !validUserId(sub) || !validVersion(ver)) return null;
  if (typeof iat !== "number" || typeof exp !== "number" || exp <= Math.floor(now / 1000)) return null;
  return { userId: sub, tokenVersion: ver, issuedAt: iat, expiresAt: exp };
}
