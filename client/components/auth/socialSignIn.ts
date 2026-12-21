"use client";

import { useAuth } from "./AuthContext";

/**
 * Sign in with Google, Microsoft (#360) or GitHub (#359), and connecting one
 * in Settings (#361), through Better Auth's client
 * (https://better-auth.com/docs/concepts/oauth). Its client sends the browser on
 * to the provider, and the provider back to `returnTo`, marked
 * `<provider>=<action>` (`github=signin`); a failure adds Better Auth's `error`
 * code (`errorCallbackURL`). AccountProvider reads the mark with socialReturn()
 * and says how it went.
 *
 * Every sign-in also asks for `newUserCallbackURL`, so a new account comes back
 * marked `<provider>=new` and the page says "Account created" (#423): the
 * buttons sit under both modes of the dialog, and Sign in makes accounts too.
 * Signing in to an account that exists comes back as a plain sign-in.
 *
 * Create account's invite code (#393) goes through Better Auth's OAuth state
 * (`additionalData`), and a new account comes back marked `<provider>=invite`
 * instead: the server joins that league or, for a wrong code, nothing, and the
 * page tells which from the session. For an account that exists the code isn't used.
 */
export type SocialProvider = "google" | "microsoft" | "github";
export type SocialAction = "signin" | "connect";

/** In the order the sign-in dialog shows them. */
export const SOCIAL_PROVIDERS: readonly SocialProvider[] = ["google", "microsoft", "github"];
export const PROVIDER_NAMES: Record<SocialProvider, string> = { google: "Google", microsoft: "Microsoft", github: "GitHub" };

/** A new account made without an invite code, and one made with it. */
const NEW_ACCOUNT = "new";
const INVITE = "invite";

const withMark = (returnTo: string, provider: SocialProvider, mark: string) =>
  `${returnTo}${returnTo.includes("?") ? "&" : "?"}${provider}=${mark}`;

export async function startSocial(provider: SocialProvider, action: SocialAction, returnTo: string, { inviteCode = "" } = {}): Promise<void> {
  // Loaded on first use, like accountApi.ts: with the toggle off nothing calls it.
  const { authClient } = await import("./authClient");
  const back = withMark(returnTo, provider, action);
  const options = { provider, callbackURL: back, errorCallbackURL: back };
  const code = inviteCode.trim();
  const created = withMark(returnTo, provider, code ? INVITE : NEW_ACCOUNT);
  const { error } =
    action === "connect"
      ? await authClient.linkSocial(options)
      : await authClient.signIn.social({ ...options, newUserCallbackURL: created, ...(code ? { additionalData: { inviteCode: code } } : {}) });
  if (error) throw new Error("Try again.");
}

/** Sign in with GitHub, or connect it in Settings. */
export const startGitHub = (action: SocialAction, returnTo: string, options: { inviteCode?: string } = {}) =>
  startSocial("github", action, returnTo, options);

// Better Auth's codes (better-auth/dist/oauth2/errors.mjs). account_not_linked
// says nothing about whether the email has an account here, and neither do we.
const GITHUB_VERIFY_EMAIL = "Add and verify an email in your GitHub settings, then try again.";
// Connecting in Settings (#361): Better Auth links only an email the provider verified.
// Microsoft's never counts as verified (lib/server/accounts/betterAuth.ts), so it's always refused.
export const MICROSOFT_REFUSED = "Microsoft sign-in works only for accounts made with Microsoft.";
const UNABLE_TO_LINK = (name: string, where: string) => `${name} hasn't verified that account's email. Verify it in ${where}, then try again.`;
const REASONS: Record<SocialProvider, Record<string, string>> = {
  github: {
    account_not_linked: "Verify your email on GitHub, or sign in with your email and password and connect GitHub in Settings > Profile.",
    email_not_found: GITHUB_VERIFY_EMAIL,
    email_not_verified: GITHUB_VERIFY_EMAIL,
    unable_to_link_account: UNABLE_TO_LINK("GitHub", "your GitHub settings"),
  },
  google: {
    account_not_linked: "Verify your email in your Google account, or sign in with your password or the button you used before.",
    unable_to_link_account: UNABLE_TO_LINK("Google", "your Google account"),
  },
  // Microsoft never links by email (#364): its email is never verified by Microsoft.
  microsoft: {
    account_not_linked: "Microsoft can't sign in to an account made another way. Sign in with your password or the button you used before.",
    email_not_found: "Your Microsoft account has no email address. Sign in another way.",
    unable_to_link_account: MICROSOFT_REFUSED,
  },
};

const reasonFor = (provider: SocialProvider, code: string) => {
  if (code === "account_already_linked_to_different_user") {
    const name = PROVIDER_NAMES[provider];
    return `That ${name} account is connected to another PongHub account. Sign in with ${name} to use that one.`;
  }
  return REASONS[provider][code] ?? "Try again.";
};

/** The providers' own code when someone presses Cancel there: their choice, not a failure. */
const CANCELLED = "access_denied";

const JOIN_SECTION = "Join a league on the Leaderboard";

/**
 * A new account whose invite code joined no league: wrong, changed since, or
 * too many wrong codes from this address. The account is made and signed in.
 */
export const inviteUnused = (email: string) => ({
  title: "Could not join the league",
  reason: `Account created for ${email}, but the invite code joined no league. Check it with your league's admin and enter it again under ${JOIN_SECTION}.`,
});

/** The toast for a new account, by whether it's in a league: where to join one if not. */
export const accountCreated = (email: string, inLeague: boolean) =>
  inLeague
    ? { description: `Signed in as ${email}.` }
    : { description: `Signed in as ${email}. To join a league, use an invite code under ${JOIN_SECTION}.`, duration: 10000 };

export type SocialReturn =
  | { outcome: "done"; title: string; href: string; created?: true; withInviteCode?: true }
  | { outcome: "failed"; title: string; reason: string; href: string }
  | { outcome: "cancelled"; href: string };

const MARKS = new Set(["signin", "connect", NEW_ACCOUNT, INVITE]);

/** How a social sign-in or Connect went, if `href` is where it came back to, and the address without its marks. */
export function socialReturn(href: string): SocialReturn | null {
  const url = new URL(href);
  const provider = SOCIAL_PROVIDERS.find((p) => MARKS.has(url.searchParams.get(p) ?? ""));
  if (!provider) return null;
  const mark = url.searchParams.get(provider);
  const name = PROVIDER_NAMES[provider];
  // Better Auth sends only a new account to newUserCallbackURL, so a failure never carries these marks.
  const created = mark === NEW_ACCOUNT || mark === INVITE;
  const action: SocialAction = mark === "connect" ? "connect" : "signin";
  const code = url.searchParams.get("error");
  for (const param of [provider, "error", "error_description"]) url.searchParams.delete(param);
  const back = `${url.pathname}${url.search}${url.hash}`;
  if (!code) {
    const title = action === "connect" ? `${name} connected` : created ? "Account created" : "Signed in";
    return { outcome: "done", title, href: back, ...(created ? { created: true as const } : {}), ...(mark === INVITE ? { withInviteCode: true as const } : {}) };
  }
  if (code === CANCELLED) return { outcome: "cancelled", href: back };
  const title = action === "connect" ? `Could not connect ${name}` : `Could not sign in with ${name}`;
  return { outcome: "failed", title, reason: reasonFor(provider, code), href: back };
}

/** The social sign-ins the server offers, in the dialog's order: only where set up, never on previews. Read once with the page. */
export function useOfferedProviders(): SocialProvider[] {
  const methods = useAuth().signInMethods;
  return SOCIAL_PROVIDERS.filter((provider) => methods.includes(provider));
}
