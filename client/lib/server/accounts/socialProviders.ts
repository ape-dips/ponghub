// Which social sign-ins are on (#268, #359, #360), read by Better Auth's instance
// (betterAuth.ts), the status route and the routes that answer 404 while one is
// off. No "server-only" import: the `auth` CLI loads betterAuth.ts, and refuses a
// config that has one. It's server code all the same (lib/server/).

/** The social sign-ins, in the order the sign-in dialog shows them. */
export const SOCIAL_PROVIDERS = ["google", "microsoft", "github"] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];

export type ProviderCredentials = { clientId: string; clientSecret: string };

// Written out name by name, as every env read in the app is.
const CREDENTIALS: Record<SocialProvider, () => [string | undefined, string | undefined]> = {
  google: () => [process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET],
  microsoft: () => [process.env.MICROSOFT_CLIENT_ID, process.env.MICROSOFT_CLIENT_SECRET],
  github: () => [process.env.GITHUB_CLIENT_ID, process.env.GITHUB_CLIENT_SECRET],
};

/**
 * The provider's OAuth app, or null when signing in with it is off: either
 * variable unset, or a preview deploy, whose changing URLs can't be registered
 * as callbacks.
 */
export function providerCredentials(provider: SocialProvider): ProviderCredentials | null {
  if (process.env.VERCEL_ENV === "preview") return null;
  const [id, secret] = CREDENTIALS[provider]();
  const clientId = (id ?? "").trim();
  const clientSecret = (secret ?? "").trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** The social sign-ins on now, in the dialog's order. */
export function offeredProviders(): SocialProvider[] {
  return SOCIAL_PROVIDERS.filter((provider) => providerCredentials(provider) !== null);
}

export const isSocialProvider = (value: string): value is SocialProvider => (SOCIAL_PROVIDERS as readonly string[]).includes(value);
