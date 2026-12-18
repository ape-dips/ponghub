"use client";

import { useEffect, useState } from "react";
import { API_BASE_URL } from "@/lib/config";

/**
 * Sign in with GitHub, and connecting it in Settings (#359), through Better
 * Auth's client (https://better-auth.com/docs/concepts/oauth). Its client sends
 * the browser on to GitHub, and GitHub back to `returnTo`. A failure comes back
 * to the same page with Better Auth's `error` code (`errorCallbackURL`), marked
 * `github=<action>` so githubReturn() knows the error is ours to show.
 */
export type GitHubAction = "signin" | "connect";

const MARK = "github";

const withMark = (returnTo: string, action: GitHubAction) =>
  `${returnTo}${returnTo.includes("?") ? "&" : "?"}${MARK}=${action}`;

export async function startGitHub(action: GitHubAction, returnTo: string): Promise<void> {
  // Loaded on first use, like accountApi.ts: with the toggle off nothing calls it.
  const { authClient } = await import("./authClient");
  const options = { provider: "github", callbackURL: returnTo, errorCallbackURL: withMark(returnTo, action) };
  const { error } = action === "connect" ? await authClient.linkSocial(options) : await authClient.signIn.social(options);
  if (error) throw new Error("Try again.");
}

const TITLES: Record<GitHubAction, string> = {
  signin: "Could not sign in with GitHub",
  connect: "Could not connect GitHub",
};

// Better Auth's codes (better-auth/dist/oauth2/errors.mjs). account_not_linked
// says nothing about whether the email has an account here, and neither do we.
const REASONS: Record<string, string> = {
  account_not_linked: "Verify your email on GitHub, or sign in with your email and password and connect GitHub in Settings.",
  account_already_linked_to_different_user: "That GitHub account is connected to another PongHub account.",
  email_not_found: "Your GitHub account needs a verified email.",
  email_not_verified: "Your GitHub account needs a verified email.",
};

/** The failure GitHub sign-in came back with, if `href` is one, and the address without its marks. */
export function githubReturn(href: string): { title: string; reason: string; href: string } | null {
  const url = new URL(href);
  const action = url.searchParams.get(MARK);
  const code = url.searchParams.get("error");
  if ((action !== "signin" && action !== "connect") || !code) return null;
  for (const param of [MARK, "error", "error_description"]) url.searchParams.delete(param);
  return { title: TITLES[action], reason: REASONS[code] ?? "Try again.", href: `${url.pathname}${url.search}${url.hash}` };
}

/** Whether the server offers GitHub sign-in: only where it's set up, never on previews. */
export function useGitHubOffered(): boolean {
  const [offered, setOffered] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`${API_BASE_URL}/auth/status`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { methods?: unknown } | null) => {
        if (live) setOffered(Array.isArray(body?.methods) && body.methods.includes("github"));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return offered;
}
