import "server-only";

import crypto from "node:crypto";
import { UnauthorizedError } from "@/lib/server/errors";

const AUTH_HEADER_NAME = "X-Ponghub-Token";
const getSharedSecret = (): string => (process.env.PONGHUB_SHARED_SECRET ?? "").trim();

// Signing key: PONGHUB_AUTH_SECRET if set, otherwise derived from the shared
// secret. Never a hard-coded fallback: anyone with the source could forge
// tokens. When neither is set auth is disabled and tokens are never checked.
function getSigningKey(): string {
  const authSecret = (process.env.PONGHUB_AUTH_SECRET ?? "").trim();
  if (authSecret) {
    return authSecret;
  }
  return crypto.createHash("sha256").update(`ponghub-token-key:${getSharedSecret()}`).digest("hex");
}

/**
 * The secret v2 session keys are derived from (lib/server/accounts/tokens.ts):
 * PONGHUB_AUTH_SECRET, or null when it's unset. Never the shared code: everyone
 * who plays knows it, and a session names one person, so anyone could forge a
 * session for any account (#280). v1 tokens may use it (getSigningKey above)
 * because they only grant what the code itself grants.
 */
export function tokenSecret(): string | null {
  return (process.env.PONGHUB_AUTH_SECRET ?? "").trim() || null;
}

const AUTH_TOKEN_TTL_SECONDS = Number.parseInt(
  process.env.PONGHUB_AUTH_TOKEN_TTL_SECONDS ?? "604800",
  10,
);
const TOKEN_TTL = Number.isFinite(AUTH_TOKEN_TTL_SECONDS) && AUTH_TOKEN_TTL_SECONDS > 0
  ? AUTH_TOKEN_TTL_SECONDS
  : 604800;
/** How long a session lasts: PONGHUB_AUTH_TOKEN_TTL_SECONDS, default a week. */
export const SESSION_TTL_SECONDS = TOKEN_TTL;

const textEncoder = new TextEncoder();

function base64UrlEncode(input: string | Uint8Array): string {
  const buffer = typeof input === "string" ? textEncoder.encode(input) : input;
  return Buffer.from(buffer)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  return Buffer.from(padded, "base64").toString("utf8");
}

function signToken(payload: string): string {
  const signature = crypto
    .createHmac("sha256", getSigningKey())
    .update(payload)
    .digest();
  return base64UrlEncode(signature);
}

export function authEnabled(): boolean {
  return Boolean(getSharedSecret());
}

export function generateAuthToken(): string {
  const payload = {
    type: "session",
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL,
  };

  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signToken(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

export function isTokenValid(token: string): boolean {
  const [payloadPart, signaturePart] = token.split(".");
  if (!payloadPart || !signaturePart) {
    return false;
  }

  const expectedSignature = signToken(payloadPart);
  const provided = Buffer.from(signaturePart);
  const expected = Buffer.from(expectedSignature);
  if (provided.length !== expected.length) {
    return false;
  }
  if (!crypto.timingSafeEqual(provided, expected)) {
    return false;
  }

  try {
    const decoded = JSON.parse(base64UrlDecode(payloadPart)) as { type?: string; exp?: number };
    if (decoded.type !== "session") {
      return false;
    }
    if (typeof decoded.exp !== "number" || decoded.exp <= Math.floor(Date.now() / 1000)) {
      return false;
    }
  } catch {
    return false;
  }

  return true;
}

export function sharedSecretMatches(candidate: string): boolean {
  const sharedSecret = getSharedSecret();
  if (!sharedSecret) {
    return false;
  }
  const left = Buffer.from(candidate);
  const right = Buffer.from(sharedSecret);
  if (left.length !== right.length) {
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}

function extractAuthToken(request: Request): string | null {
  const directHeader = request.headers.get(AUTH_HEADER_NAME);
  if (directHeader) {
    return directHeader.trim();
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization) {
    return null;
  }

  const [scheme, value] = authorization.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !value) {
    return null;
  }

  return value.trim();
}

/** Whether the request carries a valid shared-code (v1) token, in X-Ponghub-Token or as a Bearer token. */
export function hasValidAuthToken(request: Request): boolean {
  return isTokenValid(extractAuthToken(request) ?? "");
}

export function requireAuthToken(request: Request): void {
  if (!authEnabled()) {
    return;
  }
  if (!isTokenValid(extractAuthToken(request) ?? "")) {
    throw new UnauthorizedError("Unauthorized");
  }
}
