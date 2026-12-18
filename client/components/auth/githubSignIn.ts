"use client";

import { useAuth } from "./AuthContext";

/**
 * Sign in with GitHub, and connecting it in Settings (#359), through Better
 * Auth's client (https://better-auth.com/docs/concepts/oauth). Its client sends
 * the browser on to GitHub, and GitHub back to `returnTo`, marked
 * `github=<action>`; a failure adds Better Auth's `error` code
 * (`errorCallbackURL`). AccountProvider reads the mark with githubReturn() and
 * says how it went.
 */
export type GitHubAction = "signin" | "connect";

const MARK = "github";

const withMark = (returnTo: string, action: GitHubAction) =>
  `${returnTo}${returnTo.includes("?") ? "&" : "?"}${MARK}=${action}`;

export async function startGitHub(action: GitHubAction, returnTo: string): Promise<void> {
  // Loaded on first use, like accountApi.ts: with the toggle off nothing calls it.
  const { authClient } = await import("./authClient");
  const back = withMark(returnTo, action);
  const options = { provider: "github", callbackURL: back, errorCallbackURL: back };
  const { error } = action === "connect" ? await authClient.linkSocial(options) : await authClient.signIn.social(options);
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

export type GitHubReturn =
  | { outcome: "done"; title: string; href: string }
  | { outcome: "failed"; title: string; reason: string; href: string }
  | { outcome: "cancelled"; href: string };

/** How GitHub sign-in or Connect went, if `href` is where it came back to, and the address without its marks. */
export function githubReturn(href: string): GitHubReturn | null {
  const url = new URL(href);
  const action = url.searchParams.get(MARK);
  if (action !== "signin" && action !== "connect") return null;
  const code = url.searchParams.get("error");
  for (const param of [MARK, "error", "error_description"]) url.searchParams.delete(param);
  const back = `${url.pathname}${url.search}${url.hash}`;
  if (!code) return { outcome: "done", title: DONE[action], href: back };
  if (code === CANCELLED) return { outcome: "cancelled", href: back };
  return { outcome: "failed", title: FAILED[action], reason: REASONS[code] ?? "Try again.", href: back };
}

/** Whether the server offers GitHub sign-in: only where it's set up, never on previews. Read once with the page. */
export function useGitHubOffered(): boolean {
  return useAuth().signInMethods.includes("github");
}
