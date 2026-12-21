// Linking a social sign-in onto an account whose email was never verified (#360,
// #364's rule 3), called from Better Auth's databaseHooks in betterAuth.ts. No
// "server-only" import, for the `auth` CLI (see betterAuth.ts).
//
// Better Auth links a Google or GitHub sign-in to the account with the same email
// when the provider verified it (Microsoft never counts as verified, see
// betterAuth.ts). Its own default refuses the link when the account's email isn't
// verified (requireLocalEmailVerified); we link instead, and first take away
// everything the account signed in with until now, because whoever made it never
// proved the email was theirs:
// - a password: someone signed up with your email and their own password, never
//   verified, and waited for you to sign in with Google;
// - a social sign-in: a Microsoft account with your email from a directory whose
//   admin set it (Microsoft's email claim is never verified), or a GitHub account
//   whose email GitHub hadn't verified.
// Their sessions end too. The new session is made after this, so it lives. Linking
// then marks the email verified.
//
// Connecting a provider in Settings (linkSocial) is the signed-in user's own
// choice, on any email, so it takes nothing away.
import type { BetterAuthOptions } from "better-auth";
import { getOAuthState } from "better-auth/api";

type BeforeAccountCreate = NonNullable<NonNullable<NonNullable<BetterAuthOptions["databaseHooks"]>["account"]>["create"]>["before"];
type HookArgs = Parameters<NonNullable<BeforeAccountCreate>>;

export async function takeOverUnverifiedAccount(account: HookArgs[0], ctx: HookArgs[1]): Promise<void> {
  // Only an OAuth callback links a provider; anywhere else getOAuthState() throws.
  if (!ctx?.path?.startsWith("/callback/") || account.providerId === "credential") return;
  if ((await getOAuthState())?.link) return;
  const adapter = ctx.context.internalAdapter;
  const user = await adapter.findUserById(account.userId);
  if (!user || user.emailVerified) return;
  // A new user's first account finds none here.
  const earlier = await adapter.findAccounts(user.id);
  if (earlier.length === 0) return;
  for (const old of earlier) await adapter.deleteAccount(old.id);
  await adapter.deleteUserSessions(user.id);
}
