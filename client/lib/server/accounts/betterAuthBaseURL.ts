// Better Auth's base URL (#373): where the links in its emails point. No
// "server-only" import, like betterAuth.ts (the `auth` CLI loads both).
import type { BetterAuthOptions } from "better-auth";

type Env = {
  VERCEL_ENV?: string;
  VERCEL_URL?: string;
  VERCEL_BRANCH_URL?: string;
  BETTER_AUTH_URL?: string;
};

/**
 * Production and local servers: BETTER_AUTH_URL (ponghub.no comes from
 * .env.vercel.production). A preview has its own URL per deployment and one per
 * branch, so there Better Auth's dynamic base URL builds the links from the
 * request's host when it's one of the two, and from the deployment's URL for any
 * other host (Better Auth's `baseURL: { allowedHosts, fallback }`). Both hosts are
 * trusted origins too.
 */
export function authBaseURL(env: Env): BetterAuthOptions["baseURL"] {
  if (env.VERCEL_ENV === "preview" && env.VERCEL_URL) {
    return {
      allowedHosts: [env.VERCEL_BRANCH_URL, env.VERCEL_URL].filter((host): host is string => Boolean(host)),
      fallback: `https://${env.VERCEL_URL}`,
      protocol: "https",
    };
  }
  return env.BETTER_AUTH_URL?.trim() || undefined;
}
