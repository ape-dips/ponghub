// Whether sign in with GitHub is on (#268, #359), read by Better Auth's instance
// (betterAuth.ts) and by the routes that answer 404 while it's off. No
// "server-only" import: the `auth` CLI loads betterAuth.ts, and refuses a config
// that has one. It's server code all the same (lib/server/).

export type GitHubConfig = { clientId: string; clientSecret: string };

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
