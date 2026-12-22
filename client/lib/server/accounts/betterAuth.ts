// Better Auth (#364), the library that takes over sign-up, sign-in and sessions
// from the hand-written accounts code. Since #353 it answers email sign-up and
// sign-in at the catch-all app/backend/auth/[...all] (behind the accounts toggle);
// since #355 the sign-in dialog calls it (components/auth/authClient.ts); since
// #359 it signs in with GitHub, since #360 with Google and Microsoft.
// `pnpm db:migrate` creates its tables from this
// file (the `auth` CLI reads it).
//
// It reads BETTER_AUTH_SECRET itself; the base URL comes from betterAuthBaseURL.ts.
// `pnpm dev` and the e2e servers set local defaults (scripts/worktree-env.mjs);
// deploys set the secret in Vercel.
// No "server-only" import here, not even through another module: the CLI refuses
// to load a config that has one, which is why the mail module is imported where
// it's used. It's server code all the same (lib/server/).
import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { haveIBeenPwned } from "better-auth/plugins";
import { after } from "next/server";
import { authBaseURL } from "@/lib/server/accounts/betterAuthBaseURL";
import { authDatabase } from "@/lib/server/accounts/database";
import { providerCredentials } from "@/lib/server/accounts/socialProviders";

/**
 * The client's IP as Vercel sets it. Vercel overwrites X-Forwarded-For too, but
 * this one stays right even behind another proxy (Vercel's request headers docs).
 */
const CLIENT_IP_HEADER = "x-vercel-forwarded-for";

/** What Better Auth's endpoints we don't use yet answer: 404. Each comes back with its issue. */
// Your sign-in methods (#361) are on: Settings > Profile lists them (/list-accounts),
// connects one (/link-social) and disconnects one (/unlink-account, never the last,
// and only from a session signed in within the last day).
const UNUSED_PATHS = [
  // Off over HTTP only: the server calls auth.api.accountInfo for the GitHub login
  // in GET /backend/auth/me (#392), which disabledPaths doesn't affect.
  "/account-info",
  "/get-access-token",
  "/refresh-token",
  // Sessions one by one. /revoke-sessions is on: Sign out everywhere calls it
  // (#355). Password reset (#357) and change (#358) are on.
  "/verify-password",
  "/list-sessions",
  "/revoke-session",
  "/revoke-other-sessions",
  "/update-session",
  // Your account stays on our own routes (/backend/auth/me) for now. Deleting it is
  // /delete-user (#433), with the password or from a fresh session; there's no
  // confirmation email, so no link for /delete-user/callback.
  "/update-user",
  "/change-email",
  "/delete-user/callback",
];

/** What the password field says about a leaked password (#358). */
const LEAKED_PASSWORD = "This password is in a known data breach. Choose a different one.";

/** How long a password reset link works: an hour, Better Auth's default. The email says so. */
const RESET_LINK_SECONDS = 60 * 60;

const httpsUrl = (host: string | undefined) => (host ? `https://${host}` : null);

/**
 * Origins allowed to write, besides BETTER_AUTH_URL's (which Better Auth always
 * trusts). Locally the same server under its other name: `pnpm dev` serves
 * 127.0.0.1, the accounts e2e localhost. On Vercel the deployment's own URLs, so a
 * preview takes sign-ups on the address it's served from.
 */
function trustedOrigins(): string[] {
  const origins = [
    httpsUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL),
    httpsUrl(process.env.VERCEL_BRANCH_URL),
    httpsUrl(process.env.VERCEL_URL),
  ];
  const own = process.env.BETTER_AUTH_URL?.trim();
  if (own) {
    const url = new URL(own);
    const twin = { "127.0.0.1": "localhost", localhost: "127.0.0.1" }[url.hostname];
    if (twin) origins.push(`${url.protocol}//${twin}${url.port ? `:${url.port}` : ""}`);
  }
  return origins.filter((origin): origin is string => origin !== null);
}

/**
 * Sign in with Google, Microsoft (#360) and GitHub (#359), each where its client
 * id and secret are set and never on previews (socialProviders.ts). Read once,
 * when the instance is built; betterAuthRoute.ts also answers 404 for a provider's
 * endpoints whenever it's off.
 */
function socialProviders() {
  const google = providerCredentials("google");
  const microsoft = providerCredentials("microsoft");
  // GitHub's default scopes (read:user, user:email) let the provider read whether
  // GitHub verified the email, which linking needs.
  const github = providerCredentials("github");
  return {
    ...(google ? { google } : {}),
    ...(microsoft
      ? {
          microsoft: {
            ...microsoft,
            // Personal accounts and any organisation's (#364).
            tenantId: "common",
            // Microsoft's email claim is set by the account's directory and "never
            // verified by Microsoft" (Better Auth's Microsoft docs), so it never
            // counts as verified: Better Auth then never links a Microsoft sign-in to
            // an account by email (account_not_linked). Owner's decision in #364.
            mapProfileToUser: () => ({ emailVerified: false }),
            // We show no profile pictures; this saves a Graph call per sign-in.
            disableProfilePhoto: true,
          },
        }
      : {}),
    ...(github ? { github } : {}),
  };
}

export const auth = betterAuth({
  // Passed in rather than left to Better Auth: it reads BETTER_AUTH_URL from the
  // environment at runtime, and on Vercel production's value is built into the app
  // from .env.vercel.production (next.config.ts), so only process.env.NAME written
  // out here has it. Previews follow the request's host (#373).
  baseURL: authBaseURL({
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_URL: process.env.VERCEL_URL,
    VERCEL_BRANCH_URL: process.env.VERCEL_BRANCH_URL,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
  }),
  // Our API lives under /backend, not Better Auth's default /api.
  basePath: "/backend/auth",
  database: authDatabase(),
  trustedOrigins,
  disabledPaths: UNUSED_PATHS,

  emailAndPassword: {
    enabled: true,
    // No session until the email is verified. Sign-up then answers the same
    // whether the email has an account or not, so it tells nobody who has one.
    requireEmailVerification: true,
    // A forgotten password (#357): the email's link opens /reset-password with the
    // token, or with ?error=INVALID_TOKEN once it's used or older than an hour
    // (resetPasswordTokenExpiresIn, Better Auth's default). Asking answers the same
    // whether the email has an account or not, and the new password ends every
    // session the user had, so whoever knew the old one is signed out too.
    // The same link adds a password to an account that has none (Settings > Profile's
    // Add password, #361), and its email says so (#438).
    sendResetPassword: async ({ user, url }) => {
      const [mail, users] = await Promise.all([import("@/lib/server/accounts/mail"), import("@/lib/server/accounts/betterAuthUsers")]);
      const hasPassword = (await users.authAccountsOf(user.id)).some((account) => account.providerId === "credential");
      return mail.sendResetPasswordEmail({ user, url, hasPassword });
    },
    resetPasswordTokenExpiresIn: RESET_LINK_SECONDS,
    revokeSessionsOnPasswordReset: true,
  },
  emailVerification: {
    sendOnSignUp: true,
    // Signing in before verifying answers EMAIL_NOT_VERIFIED, and the dialog then
    // asks for a new link (sendVerificationEmail with its page as callbackURL, #379).
    // Sign-in's own link would return to "/": a callbackURL on sign-in makes Better
    // Auth's client navigate on every successful sign-in.
    sendOnSignIn: false,
    // Opening the link signs the user in and returns them to the page they signed
    // up on (the dialog sends it as callbackURL).
    autoSignInAfterVerification: true,
    sendVerificationEmail: async (data) => (await import("@/lib/server/accounts/mail")).sendVerificationEmail(data),
  },

  // Deleting your account (#433): the password, or without one a session signed in
  // within the last day (session.freshAge, Better Auth's default), so an account
  // with no password (GitHub, Google, Microsoft) signs in again first. No
  // confirmation email (sendDeleteAccountVerification): Better Auth would send it
  // to every account, password or not, and some GitHub accounts have no email.
  // Our refusals (only admin of a league, last site admin: 409) run before Better
  // Auth deletes anything; our records in Redis go after (betterAuthDeletion.ts).
  user: {
    deleteUser: {
      enabled: true,
      beforeDelete: async (user) => (await import("@/lib/server/accounts/betterAuthDeletion")).beforeDeleteUser(user),
      afterDelete: async (user) => (await import("@/lib/server/accounts/betterAuthDeletion")).afterDeleteUser(user),
    },
  },

  socialProviders: socialProviders(),
  account: {
    accountLinking: {
      enabled: true,
      // #364's rule: a social sign-in whose email has an account links to it only
      // when the provider verified that email (Better Auth's default): Google and
      // GitHub, never Microsoft (see socialProviders above). A trusted provider would
      // link even on an unverified email, so none is.
      trustedProviders: [],
      // Better Auth would refuse the link when the account's own email isn't
      // verified. We link, and the account.create hook below first takes away
      // whatever it signed in with until now (#360). Deprecated in 1.7: Better Auth
      // means to make the refusal unconditional in the next minor, which the guard
      // tests in tests/integration/oidcSignIn.test.ts would catch.
      requireLocalEmailVerified: false,
      // Connecting GitHub in Settings (linkSocial) needs a live session, so it may
      // be a GitHub account with another email. Signing in never links on a
      // different email: that's matched by email.
      allowDifferentEmails: true,
    },
  },

  // Sign-up checks our name rules and the invite code the dialog sends next to
  // the account (#355): a wrong code is refused before the account is made.
  // Imported where it's used, like the mail module (server-only code, see above).
  // A new password always ends the user's other sessions (#358), whatever the
  // request asks: whoever knew the old one is signed out. This browser gets a new session.
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/change-password") {
        const body: unknown = ctx.body;
        return { context: { body: { ...(body && typeof body === "object" ? body : {}), revokeOtherSessions: true } } };
      }
      if (ctx.path !== "/sign-up/email") return;
      const { checkSignUp } = await import("@/lib/server/accounts/betterAuthSignUp");
      return { context: { body: await checkSignUp(ctx.body, ctx.request, ctx.context.password.config) } };
    }),
  },

  // Every user gets a record in Redis under Better Auth's id (#354): the leagues
  // they're in, their players there, whether they're a site admin. Empty at first,
  // or in the league of the invite code they signed up with, by email (#355) or
  // GitHub (#393); currentUser() makes it too, for a user whose record is gone.
  databaseHooks: {
    account: {
      create: {
        // Linking onto an account whose email was never verified (#360): see betterAuthLinking.ts.
        before: async (account, ctx) => {
          const { takeOverUnverifiedAccount } = await import("@/lib/server/accounts/betterAuthLinking");
          await takeOverUnverifiedAccount(account, ctx);
        },
      },
    },
    user: {
      create: {
        // The user is already saved when this runs: a Redis error is logged, not
        // turned into a failed sign-up. currentUser() makes the record on first use.
        after: async (user, ctx) => {
          try {
            const { newUserInvite, setUpNewUser } = await import("@/lib/server/accounts/betterAuthSignUp");
            await setUpNewUser(user, await newUserInvite(ctx));
          } catch (error) {
            console.error("Could not save the account record of a new Better Auth user", error);
          }
        },
      },
    },
  },

  // Leaked passwords are refused (#358) at sign-up, password change and reset
  // (the plugin's default paths). Have I Been Pwned is sent only the first 5
  // characters of the password's SHA-1 hash. When it can't be reached no new
  // password is accepted (500); signing in never asks it.
  plugins: [haveIBeenPwned({ customPasswordCompromisedMessage: LEAKED_PASSWORD })],

  // Limits per client IP, counted in Postgres so every Vercel instance shares them:
  // Better Auth's defaults (sign-up and sign-in 3 per 10 seconds, the verification and reset
  // emails 3 a minute, the rest 100 per 10 seconds). Without Vercel's header (a local
  // server, the tests) there's no client IP, and Better Auth would put everyone in
  // one bucket; that request isn't counted instead.
  rateLimit: {
    enabled: true,
    storage: "database",
    customRules: {
      "/**": (request, rule) => (request.headers.get(CLIENT_IP_HEADER) ? rule : false),
    },
  },

  advanced: {
    // Writes from origins other than ours (see trustedOrigins) are refused. Better
    // Auth skips that check under a test runner unless told not to; this keeps it on,
    // so the integration tests run the checks production does.
    disableOriginCheck: false,
    ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    // Emails go out after the response, so a slow send doesn't hold it up or show
    // in its timing (Better Auth's email docs). Next's after() keeps the function
    // alive until they're done, the way Vercel recommends on Next.js 15.1 and later.
    backgroundTasks: { handler: (promise) => after(promise) },
  },
});
