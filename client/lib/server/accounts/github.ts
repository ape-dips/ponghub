import "server-only";

import crypto from "node:crypto";
import { NotFoundError } from "@/lib/server/errors";
import { requireAccountsEnabled } from "@/lib/server/accounts/session";

// GitHub's OAuth web flow, by hand (#268), following
// https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps:
// authorize with state and an S256 PKCE challenge, exchange the code with the
// client secret and the verifier, then read GET /user with the token. No scopes:
// the public profile is all sign-in needs.

const AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
const TOKEN_URL = "https://github.com/login/oauth/access_token";
const USER_URL = "https://api.github.com/user";
const TIMEOUT_MS = 10_000;

export type GitHubConfig = { clientId: string; clientSecret: string };
export type GitHubProfile = { id: number; login: string; name: string | null };

/**
 * The OAuth app's credentials, or null when GitHub sign-in is off: either
 * variable unset, or a preview deploy, whose changing URLs can't be registered
 * as callbacks.
 */
export function githubConfig(): GitHubConfig | null {
  if (process.env.VERCEL_ENV === "preview") return null;
  const clientId = (process.env.GITHUB_CLIENT_ID ?? "").trim();
  const clientSecret = (process.env.GITHUB_CLIENT_SECRET ?? "").trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** GitHub routes answer 404 unless accounts are on and GitHub is configured. */
export function requireGitHub(): GitHubConfig {
  requireAccountsEnabled();
  const config = githubConfig();
  if (!config) throw new NotFoundError("Not found");
  return config;
}

const random = () => crypto.randomBytes(32).toString("base64url");

/** A fresh state, and a PKCE verifier with its S256 challenge. Each is 43 base64url characters. */
export function newAuthorization(): { state: string; verifier: string; challenge: string } {
  const verifier = random();
  return { state: random(), verifier, challenge: crypto.createHash("sha256").update(verifier).digest("base64url") };
}

/** Constant-time comparison of the state GitHub sent back with the one in the cookie. */
export function sameState(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/**
 * Where to go after signing in: a path on this site, or "/". Only one leading
 * slash, no backslashes or control characters, so `//evil.test` or `/\evil.test`
 * can't become an open redirect.
 */
export function safeReturnTo(raw: string | null): string {
  if (!raw || raw.length > 2000 || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return "/";
  return raw;
}

export const callbackUrl = (request: Request) => new URL("/backend/auth/github/callback", request.url).href;

export function authorizeUrl(config: GitHubConfig, request: Request, state: string, challenge: string): string {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", callbackUrl(request));
  url.searchParams.set("scope", "");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.href;
}

/**
 * The signed-in GitHub user, or null when GitHub refuses the code or the token,
 * or doesn't answer. GitHub answers a refused code with 200 and an `error` field.
 */
export async function fetchGitHubProfile(
  config: GitHubConfig,
  request: Request,
  code: string,
  verifier: string,
): Promise<GitHubProfile | null> {
  try {
    const tokenResponse = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        redirect_uri: callbackUrl(request),
        code_verifier: verifier,
      }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!tokenResponse.ok) return null;
    const { access_token: token } = (await tokenResponse.json()) as { access_token?: unknown };
    if (typeof token !== "string" || !token) return null;

    const userResponse = await fetch(USER_URL, {
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "User-Agent": "PongHub" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!userResponse.ok) return null;
    const { id, login, name } = (await userResponse.json()) as Record<string, unknown>;
    if (!Number.isSafeInteger(id) || (id as number) <= 0 || typeof login !== "string" || !login) return null;
    return { id: id as number, login, name: typeof name === "string" && name.trim() ? name.trim() : null };
  } catch {
    return null;
  }
}
