"use client";

import { useAuth } from "./AuthContext";

/**
 * Sign in with GitHub, and connecting it in Settings (#359), through Better
 * Auth's client (https://better-auth.com/docs/concepts/oauth). Its client sends
 * the browser on to GitHub, and GitHub back to `returnTo`, marked
 * `github=<action>`; a failure adds Better Auth's `error` code
 * (`errorCallbackURL`). AccountProvider reads the mark with githubReturn() and
 * says how it went.
 *
 * Create account's invite code (#393) goes through Better Auth's OAuth state
 * (`additionalData`), and a new account comes back marked `github=invite`
 * (`newUserCallbackURL`): the server joins that league or, for a wrong code,
 * nothing, and the page tells which from the session. GitHub signing in to an
 * account that exists comes back as a plain sign-in; the code isn't used.
 */
export type GitHubAction = "signin" | "connect";

const MARK = "github";
/** A new account made with an invite code. */
const INVITE = "invite";

const withMark = (returnTo: string, mark: string) => `${returnTo}${returnTo.includes("?") ? "&" : "?"}${MARK}=${mark}`;

export async function startGitHub(action: GitHubAction, returnTo: string, { inviteCode = "" } = {}): Promise<void> {
  // Loaded on first use, like accountApi.ts: with the toggle off nothing calls it.
  const { authClient } = await import("./authClient");
  const back = withMark(returnTo, action);
  const options = { provider: "github", callbackURL: back, errorCallbackURL: back };
  const code = inviteCode.trim();
  const invite = code ? { newUserCallbackURL: withMark(returnTo, INVITE), additionalData: { inviteCode: code } } : {};
  const { error } = action === "connect" ? await authClient.linkSocial(options) : await authClient.signIn.social({ ...options, ...invite });
  if (error) throw new Error("Try again.");
}

const DONE: Record<GitHubAction, string> = { signin: "Signed in", connect: "GitHub connected" };
const FAILED: Record<GitHubAction, string> = { signin: "Could not sign in with GitHub", connect: "Could not connect GitHub" };

// Better Auth's codes (better-auth/dist/oauth2/errors.mjs). account_not_linked
// says nothing about whether the email has an account here, and neither do we.
const VERIFY_EMAIL = "Add and verify an email in your GitHub settings, then try again.";
const REASONS: Record<string, string> = {
  account_not_linked: "Verify your email on GitHub, or sign in with your email and password and connect GitHub in Settings > Profile.",
  account_already_linked_to_different_user: "That GitHub account is connected to another PongHub account. Sign in with GitHub to use that one.",
  email_not_found: VERIFY_EMAIL,
  email_not_verified: VERIFY_EMAIL,
};

/** GitHub's own code when someone presses Cancel there: their choice, not a failure. */
const CANCELLED = "access_denied";

/**
 * A new account whose invite code joined no league: wrong, changed since, or
 * too many wrong codes from this address. The account is made and signed in.
 */
export const INVITE_UNUSED = {
  title: "Could not join the league",
  reason: "You're signed in. Check the invite code with your league's admin and enter it again under Join a league on the Leaderboard.",
};

export type GitHubReturn =
  | { outcome: "done"; title: string; href: string; withInviteCode?: true }
  | { outcome: "failed"; title: string; reason: string; href: string }
  | { outcome: "cancelled"; href: string };

/** How GitHub sign-in or Connect went, if `href` is where it came back to, and the address without its marks. */
export function githubReturn(href: string): GitHubReturn | null {
  const url = new URL(href);
  const mark = url.searchParams.get(MARK);
  if (mark !== "signin" && mark !== "connect" && mark !== INVITE) return null;
  // Better Auth sends only a new account to newUserCallbackURL, so a failure never carries this mark.
  const action: GitHubAction = mark === "connect" ? "connect" : "signin";
  const code = url.searchParams.get("error");
  for (const param of [MARK, "error", "error_description"]) url.searchParams.delete(param);
  const back = `${url.pathname}${url.search}${url.hash}`;
  if (!code) return { outcome: "done", title: DONE[action], href: back, ...(mark === INVITE ? { withInviteCode: true as const } : {}) };
  if (code === CANCELLED) return { outcome: "cancelled", href: back };
  return { outcome: "failed", title: FAILED[action], reason: REASONS[code] ?? "Try again.", href: back };
}

/** Whether the server offers GitHub sign-in: only where it's set up, never on previews. Read once with the page. */
export function useGitHubOffered(): boolean {
  return useAuth().signInMethods.includes("github");
}
