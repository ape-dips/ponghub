# Choosing an auth library (#348)

Accounts (#257) were hand-written: password hashing, session cookies, sign-in limits and GitHub sign-in. A review found gaps that trusted libraries already close: no password reset or change (#345), leaked passwords accepted (#347), sign-out that doesn't end the session on the server, no email verification and no security headers. Accounts are behind the `accounts` toggle and not live in production, so nobody's account needs migrating. Now is the cheapest time to switch.

Researched 2026-12-16. Versions and prices are from that day. The owner's decisions on the open questions (2026-12-16) are folded in; see Owner's decisions.

## Decision

**Use [Better Auth](https://www.better-auth.com) 1.7, with a small Postgres database on Neon (Frankfurt, free plan, through the Vercel Marketplace) and email through Resend from `noreply@ponghub.no`.**

- Better Auth owns sign-up, sign-in, sessions, email verification, password reset and change, the leaked-password check and the social logins.
- Sign-in at launch: email and password, Google, Microsoft (personal and work accounts) and GitHub.
- Leagues, roles, invite codes, site admins, the account-to-player link and the legacy shared code stay ours, in Redis as now.
- Cost at our size: 0 kr a month.

## Why

1. **It is the library both main open-source options now point to.** The Auth.js team handed Auth.js to Better Auth in September 2025 and recommends Better Auth for new projects. Auth.js gets security fixes only, and its v5 never left beta.
2. **It covers what the owner asked for without our own code.** Email and password with verification and reset, Google, Microsoft (personal and work accounts) and GitHub are all built in. Auth.js leaves passwords, reset and verification to us, which is the code we want to stop owning.
3. **User data stays in the EU.** The database runs in Frankfurt, email goes out from Ireland. Clerk and WorkOS keep user data in the US only.
4. **It runs inside our app.** Route handlers call it with a plain `Request`, so the integration tests stay HTTP-only (checked, see Tests below).
5. **Little lock-in.** It's MIT licensed and the data is ours, in ordinary Postgres tables.

**The honest downside:** Better Auth has published many security advisories (49 on its GitHub page, 12 in the release of 2026-11-03 alone). Most hit plugins we won't use (Expo, Electron, SSO, Stripe, phone number, SCIM). A few hit the core, all fixed in 1.7.16. Only the latest version is supported, so we must take updates quickly. Dependabot already opens the PRs. Keeping to the core and few plugins keeps our exposure small. No third-party audit report is published.

**Why not a hosted service:** Clerk would be less work, but user data lives in the US with no EU option, the sign-in UI and user database are theirs, and leaving means a user export. WorkOS is the same on data location and needs USD 99 a month for its sign-in pages on our domain. Entra External ID keeps data in Europe, but has no GitHub login. None of them is clearly better for us than a maintained library.

## What we need

From the issue and the owner's messages of 2026-12-16:

- Players include people outside work and outside tech. Sign-in offers several social logins (Google, Microsoft personal and work, GitHub) **and** email and password for people who use password managers, aliases and random passwords. Company-only Entra ID is out as the main method.
- Linking several sign-in methods to one account must be safe: never link on an email nobody verified.
- Email verification and password reset, sent from `ponghub.no`.
- We only have Upstash Redis today.
- A Norwegian company, so GDPR, and EU data location is preferred.
- One office now, a few later.

## Comparison

| | Better Auth | Auth.js | Clerk | WorkOS AuthKit | Entra External ID |
|---|---|---|---|---|---|
| Kind | Library (MIT) | Library (ISC) | Hosted | Hosted | Hosted |
| Owner | Vercel (since 2026-07-07) | Better Auth team (since 2025-09) | Clerk, Inc. | WorkOS | Microsoft |
| Version | 1.7.30 (2026-12-12) | 4.24.15 stable, 5.0.0-beta.32 (both 2026-07-20) | `@clerk/nextjs` 7.15.1 | `@workos-inc/authkit-nextjs` 4.7.0 | OIDC, no Next.js SDK checked |
| Status | Active, frequent releases | Security fixes only, no v5 plans | Active | Active | Active |
| Security record | Many advisories, fixed in coordinated releases; 72-hour response policy | 4 advisories fixed 2026-07-21 | Not researched in depth | Not researched in depth | Microsoft's |
| Next.js 16 | Yes (peer `next ^16`, docs cover `proxy.ts`) | Yes (peer `next ^16`) | Yes | Yes | Generic OIDC |
| Storage | SQL database for users; Redis only for sessions and counters | Has an Upstash Redis adapter | Theirs | Theirs | Theirs |
| User data location | Ours: Neon Frankfurt | Ours | US only | US only | Europe, picked at tenant creation |
| Price at our size | 0 (Neon free plan) | 0 | 0 up to 50,000 retained users | 0 up to 1M users; custom domain USD 99/month | 0 up to 50,000 users |
| Email + password | Yes, with verification, reset, change | Credentials provider only: hashing, reset and verification are ours | Yes | Yes | Yes |
| Google | Yes | Yes | Yes | Yes | Yes |
| Microsoft personal + work | Yes (`tenantId: "common"`) | Yes | Yes | Yes | Yes |
| GitHub | Yes | Yes | Yes | Yes | **No** (not listed) |
| Safe linking | Links only provider-verified emails, onto verified local accounts by default; per-provider control through profile mapping | Off by default; manual linking is ours | Built in | Built in | Built in |
| Leaked-password check | Plugin (Have I Been Pwned) | Ours | Built in | Not checked | Not checked |
| Integration tests HTTP-only | Yes (in-process) | Yes | No: calls go to their servers, needs mocks | No, same | No, same |
| Lock-in | Low: our tables, MIT | Low | High: users, UI, sessions | High | High |

Not verified: Clerk's and WorkOS's security records, whether WorkOS's Microsoft login covers personal accounts, and Entra External ID's price above 50,000 users. None changes the decision.

### Auth.js

The Auth.js team announced on 2025-09-26 that Better Auth took over, that it "continues to receive security and critical fixes", and recommended Better Auth "as the best way forward for most teams". A maintainer added: "We don't have any immediate plans for v5." Its one advantage for us is the official Upstash Redis adapter, so no new database. But its Credentials provider leaves hashing, sign-up, reset and rate limits to us ("Your own logic for dealing with plaintext password strings; be careful!"), which is the hand-written code this issue wants gone.

### Better Auth's own plugins

| Plugin | Use it? | Why |
|---|---|---|
| Have I Been Pwned | Yes | Refuses leaked passwords at sign-up and password change (#347). Sends only a 5-character hash prefix. The docs don't say it runs on password reset; test that. |
| Organization | No | Leagues map badly: it requires a slug (ours have none since #323), its invitations are tied to one email (ours are shareable codes), and memberships would move to Postgres while league data stays in Redis. Our league code is domain logic, not authentication. |
| Admin | No | Our site admins also come from the env and already work. |
| Redis secondary storage | No | Sessions in Postgres only, so sign-out ends a session at once. The 2026-11-03 release fixed revoked sessions staying valid with secondary storage or the cookie cache; one store avoids that class of bug. Leave the cookie cache off for the same reason. |

## Storage

Better Auth needs a SQL database for users and accounts. Its docs list Redis only as secondary storage, and there's no Redis adapter, official or community (a proposal, better-auth#9332, is open). Writing our own Redis adapter would be hand-built storage for the most sensitive records, so no.

**Neon Postgres through the Vercel Marketplace** (approved by the owner):

- Free plan: 1 GB storage and 100 compute-hours a month per project, far more than a few offices need. Paid use starts at USD 0.106 per compute-hour, no monthly fee.
- Region `aws-eu-central-1` (Frankfurt).
- It suspends after 5 minutes idle, so the first request after a quiet spell waits for it to wake. Only account requests touch it: Leaderboard and league data stay in Redis.
- Neon is owned by Databricks (announced 2025-05-14).
- Four tables: `user`, `session`, `account`, `verification` (created by Better Auth's migration, checked).

Upstash Redis keeps everything else: league data, the league registry, memberships, site admins, invite-code limits and the shared-code login counter.

### Preview deploys: one shared preview database

The owner wanted a Neon branch per preview deploy if it costs nothing extra. It costs nothing, but it doesn't fit the free plan's limits:

- The free plan allows **10 branches per project**, counting the main branch, and offers no extra branches: "branch creation fails once you reach 10 per project" ([Neon plans](https://neon.com/docs/introduction/plans)).
- Preview branches "are automatically deleted when their corresponding Vercel deployments are removed", and Vercel keeps preview deployments for 6 months by default, so branches "can persist long after a PR is closed" ([Neon's Vercel integration](https://neon.com/docs/guides/vercel-managed-integration)).

The agent team opens far more than 9 PRs within 6 months, often more than 9 at once, so previews would soon fail to get a database. **So previews use one shared preview database**, a second Neon project or database next to production's, like the shared `preview:` keys in Redis. 0 kr.

### Keeping preview accounts and preview Redis consistent

Accounts live in Postgres, memberships and league data in Redis. On previews both are shared, but they can still drift: one is reseeded and the other isn't, or an account is deleted while a member index still lists it. The same can happen locally. Pages must not break when that happens:

1. **A user id in Redis with no user in Postgres is skipped, never an error.** Member lists, member counts, the site admins list and the account picker leave it out. Leaderboards and match history don't read users at all: they show players, so they're unaffected.
2. **A signed-in user with no Redis record gets an empty one** (no memberships) on first use, as accounts from before memberships do today.
3. **A membership in a league that no longer exists is skipped**, as now.
4. **Stale ids are removed on the next write** to that member index or user record, so the drift heals.
5. **`pnpm redis:seed:preview` writes both stores together**: preview accounts through Better Auth into the preview database, then their memberships into Redis. Resetting one means reseeding both.

Integration tests cover 1 to 3 (issue 4 in the plan).

## Linking sign-in methods safely

The owner's rule: a social login with the same email as an existing account links to it automatically when the provider verified the email, but only for Google and GitHub, never Microsoft. If the existing account's email was never verified, its password is removed when linking.

How that maps to Better Auth 1.7.30 (read in its source, `oauth2/link-account.mjs` and the providers):

1. **Automatic linking only on a provider-verified email.** That's Better Auth's default: it links when the provider reports the email as verified. Google sends `email_verified`; GitHub's provider checks the address is verified in GitHub's email list. **`trustedProviders` stays empty**: a trusted provider links even when its email is *not* verified, which is the opposite of what we want.
2. **Never Microsoft.** Better Auth's Microsoft provider counts the email as verified when Microsoft's claims say so, and Better Auth's docs say Entra's `email` claim is "never verified by Microsoft". So our Microsoft config maps every profile to `emailVerified: false` (`mapProfileToUser`), and Better Auth then refuses to link it by email (`account_not_linked`). The page says to sign in the usual way and connect Microsoft in Settings.
3. **An existing account whose email was never verified loses its password on link.** This stops a pre-account takeover: someone signs up with your email and their own password, never verifies, and waits for you to sign in with Google. Better Auth's default (`requireLocalEmailVerified`, true in 1.7.30, found in the source, not in the docs) refuses such links instead. We turn it off and add a hook (`databaseHooks.account.create.before`): when a social account is linked to a user whose email isn't verified, delete that user's password account and end all their sessions before the link is saved. Linking then marks the email as verified.
4. **Connect other methods from Settings**, while signed in (`linkSocial`). The session must be live when linking starts and when the provider redirects back.
5. **Email and password accounts verify their email before the first sign-in** (`requireEmailVerification: true`). Then sign-up answers the same whether the email exists or not (checked).
6. **Removing the last sign-in method is refused.** Better Auth does this by default.

The tests for 2 and 3 are in issue 10 of the plan.

## What we delete, keep and adapt

| Code | Fate |
|---|---|
| `lib/server/accounts/passwords.ts` | Delete. Better Auth hashes (scrypt by default; we can pass Argon2id). |
| `lib/server/accounts/tokens.ts` | Delete. Sessions and OAuth state are Better Auth's. |
| `lib/server/accounts/attempts.ts` | Delete. Better Auth limits sign-in per IP (3 per 10 seconds by default, counted in Postgres). It must read Vercel's client IP header (`ipAddressHeaders`), and has no per-email limit like ours; add one as a custom rule if needed. |
| `lib/server/accounts/github.ts`, `githubAccounts.ts` | Delete. Better Auth's GitHub provider. |
| `app/backend/auth/{signup,signin,signout,session,github}` | Delete. One catch-all `app/backend/auth/[...all]/route.ts` (`toNextJsHandler`), with `disabledPaths` for every endpoint we don't use. `login`, `status` and `me` stay: static segments win over the catch-all. |
| `lib/server/accounts/session.ts` | Shrink. `currentUser()` calls `auth.api.getSession`. `requireSameOrigin()` stays for our own cookie writes. Cookie code goes. |
| `lib/server/accounts/users.ts` | Shrink. Sign-up and sign-in go; joining a league with an invite code at sign-up moves to a Better Auth hook. |
| `lib/server/accounts/limits.ts` | Shrink. Sign-up limits go to Better Auth; invite-code limits stay. |
| `lib/server/accounts/storage.ts` | Shrink. The Redis record keeps memberships under Better Auth's user id. Email, GitHub id, password hash and token version move out. |
| `lib/server/accounts/selfService.ts` | Adapt. Delete account, export and disconnecting a provider call Better Auth, then clean up memberships. |
| `lib/server/accounts/siteAdmins.ts` | Adapt. `github:<id>` entries look up Better Auth's `account` table. |
| `lib/server/accounts/permissions.ts`, `lib/permissions.ts` | Keep. `requireRole()` reads the user from the new `currentUser()`. |
| `lib/server/groupRegistry.ts`, `groupAdmin.ts`, `members.ts`, `playerLinks.ts`, `siteAdminService.ts` | Keep. |
| `lib/server/auth.ts` (shared code, v1 tokens), backup token | Keep until #270. |
| `PONGHUB_AUTH_SECRET` | Keep, passed to Better Auth as its `secret`. |

New env vars: `DATABASE_URL`, `RESEND_API_KEY`, `GOOGLE_CLIENT_ID`/`_SECRET`, `MICROSOFT_CLIENT_ID`/`_SECRET`.

Not solved by any auth library: **security headers** (CSP, `frame-ancestors`). They go in `next.config.ts` following the Next.js CSP guide; issue 12 below.

## Email setup

Resend, region `eu-west-1` (Ireland), sending from **`noreply@ponghub.no`** (the owner chose the root domain). Free plan: 3,000 emails a month, 100 a day. The region can't be changed later without re-adding the domain.

The owner adds the domain `ponghub.no` in Resend, then these records at the DNS provider (domene.no). Copy the exact values from Resend's domain page; the ones below show the shape.

| Type | Name | Value |
|---|---|---|
| TXT | `resend._domainkey` | The DKIM key Resend shows (`p=MIGfMA0...`) |
| MX | `send` | `feedback-smtp.eu-west-1.amazonses.com`, priority 10 |
| TXT | `send` | `v=spf1 include:amazonses.com ~all` |
| TXT | `_dmarc` | `v=DMARC1; p=none;` to start, `p=quarantine` once mail flows |

**SPF:** a name may have only one SPF record. Resend's SPF goes on `send.ponghub.no` (the bounce address), not on `ponghub.no` itself, so it doesn't touch the root. On 2026-12-16 `ponghub.no` had no TXT (so no SPF) and no MX record. If an SPF record is ever added on `ponghub.no` or `send.ponghub.no` (say, for a mailbox provider), merge the `include:` into the one record, never add a second.

Domains added after August 2026 may get CNAME records for sending instead of the MX and TXT pair on `send`. If so, add what Resend shows, unproxied. Nobody reads `noreply@`: there's no MX on `ponghub.no`, so replies bounce.

## Setting up the sign-in providers

| Provider | Where | Cost | Note |
|---|---|---|---|
| GitHub | The existing GitHub OAuth app (`docs/github-sign-in.md`) | Free | New callback URL |
| Google | Google Cloud console, OAuth client | Free | Consent screen with app name and privacy page |
| Microsoft | App registration in the owner's own personal Entra directory, supported accounts "any organizational directory and personal Microsoft accounts" | Free | Better Auth `tenantId: "common"`. Not the work tenant `ki-prod` |

Preview deploys keep social logins off, as GitHub is today: their URLs change, so no provider can call them back. Email and password works there.

## Tests

- **Integration tests stay HTTP-only.** A throwaway check (Better Auth 1.7.30, PGlite as an in-process Postgres, Node 24) ran sign-up, the verification link, sign-in, session, sign-out and password reset, all as plain `Request`s to `auth.handler`. Results: sign-up gave the same 200 for a new and an existing email; sign-in before verifying gave 403 `EMAIL_NOT_VERIFIED`; after sign-out the old cookie's session was `null`; the reset email was sent; GitHub sign-in started with a state. So the harness gets a fresh PGlite per test file next to `fakeRedis.ts`, and a fake mailer that keeps the links.
- **Social logins in tests:** the providers' token and profile endpoints are answered by a fake `fetch` in the harness, as `tests/integration/harness/github.ts` does for GitHub today. Our app is still called over HTTP only.
- **e2e and local dev** need a real Postgres: a container next to Redis in `pnpm redis:up`, one database per worktree like the Redis prefix.
- **The auth sweep** classifies the catch-all route's writes (sign-up and sign-in are public writes).
- Seeds write accounts through Better Auth's API, not its tables.

## Migration plan

Final, in order. Each is one PR of at most size M; the orchestrator can file them as written, as sub-issues of #257. Every PR updates the docs its change touches (`docs/accounts.md`, CLAUDE.md, README); issue 13 is the last sweep.

| # | Title | Size | Depends on |
|---|---|---|---|
| 0 | chore(accounts): owner set-up for Neon, Resend and sign-in apps | S | — |
| 1 | chore(accounts): Postgres for accounts in dev, tests and CI | M | — |
| 2 | feat(accounts): send account emails through Resend | S | — |
| 3 | feat(accounts): Better Auth endpoints for email sign-up and sign-in | M | 1, 2 |
| 4 | feat(accounts): the session comes from Better Auth | M | 3 |
| 5 | feat(accounts): sign-in dialog on Better Auth | M | 4 |
| 6 | refactor(accounts): remove the hand-written sign-in | M | 5 |
| 7 | feat(accounts): reset a forgotten password by email | M | 6 |
| 8 | feat(accounts): change password, sign out everywhere, refuse leaked passwords | M | 7 |
| 9 | feat(accounts): sign in with GitHub through Better Auth | M | 6; 0 for production |
| 10 | feat(accounts): sign in with Google and Microsoft, with safe linking | M | 9; 0 for production |
| 11 | feat(accounts): your sign-in methods in Settings | M | 10 |
| 12 | feat: security headers on every page | M | — |
| 13 | docs(accounts): accounts docs after Better Auth | S | 11 |

**0. chore(accounts): owner set-up for Neon, Resend and sign-in apps.** Agent: owner. Create Neon from the Vercel Marketplace in Frankfurt, a production and a shared preview database, without preview branching; `DATABASE_URL` per environment. Add `ponghub.no` to Resend in `eu-west-1`, add the DNS records above, set `RESEND_API_KEY`. Register the Google OAuth client and the Microsoft app (personal Entra directory, any Microsoft account); set their ids and secrets for production. Change the GitHub OAuth app's callback URL when issue 9 ships. Blocks only shipping to previews and production, not the code.

**1. chore(accounts): Postgres for accounts in dev, tests and CI.** A Postgres container in `pnpm redis:up` with one database per worktree (`scripts/worktree-env.mjs`), `DATABASE_URL` in `lib/env.ts`, PGlite per test file in the integration harness, Postgres for e2e and CI. The Better Auth config module (`lib/server/accounts/betterAuth.ts`) with the database only, and `pnpm db:migrate` running Better Auth's migration. No routes yet. Docs: `docs/parallel-worktrees.md`, CLAUDE.md commands and env vars.

**2. feat(accounts): send account emails through Resend.** A mail module on the Resend SDK, from `PongHub <noreply@ponghub.no>`; locally it prints the link, in tests the harness keeps the messages (`harness/mail.ts`). The verification and reset emails, short plain text with a simple HTML version, in the rubric's tone.

**3. feat(accounts): Better Auth endpoints for email sign-up and sign-in.** The catch-all `app/backend/auth/[...all]/route.ts`, email and password with `requireEmailVerification`, rate limits stored in Postgres reading Vercel's client IP header, `trustedOrigins`, `disabledPaths` for unused endpoints. Classify its writes in the auth sweep. Integration tests over HTTP: same answer for a new and an existing email, 403 before verifying, sign-in after the link, sign-out ends the session on the server. The old routes and UI stay as they are.

**4. feat(accounts): the session comes from Better Auth.** `currentUser()`, `requireRole()` and `groupAdmin.ts` read `auth.api.getSession`, and the old cookie until issue 6. Better Auth's user id keys the Redis record (memberships, member index, player links, `user:<id>` site admins); a hook creates an empty record when a user is created. `GET /backend/auth/session` keeps its response. The consistency rules above, with integration tests: a member index id with no user is left out of member lists and counts, a user with no record gets one, a membership in a deleted league is skipped.

**5. feat(accounts): sign-in dialog on Better Auth.** The dialog and `AccountProvider` call Better Auth's endpoints. Create account then says to check your email. The invite code at sign-up goes through a Better Auth hook that refuses a wrong code before the account is made and counts it against the IP as now. Better Auth's error codes map to our copy. Accounts e2e updated.

**6. refactor(accounts): remove the hand-written sign-in.** Delete the `signup`, `signin`, `signout` and `session` routes, `passwords.ts`, the session half of `tokens.ts`, `attempts.ts`, the sign-up limits in `limits.ts` and the old-cookie fallback. Seeds write accounts through Better Auth (`scripts/seed-accounts.mjs`, local and the shared preview database) and memberships into Redis; `seedData.test.ts` signs in with them.

**7. feat(accounts): reset a forgotten password by email.** "Forgot password" in the sign-in dialog, the request and reset pages, `revokeSessionsOnPasswordReset: true`. Integration test for the flow and that old sessions end; e2e for the pages. Part of #345.

**8. feat(accounts): change password, sign out everywhere, refuse leaked passwords.** Settings > Privacy: change password (ends other sessions), sign out everywhere. The Have I Been Pwned plugin, tested at sign-up, password change and reset. Closes #345 and #347.

**9. feat(accounts): sign in with GitHub through Better Auth.** Better Auth's GitHub provider replaces `github.ts`, `githubAccounts.ts` and the OAuth half of `tokens.ts`; `github:<id>` site admins look up Better Auth's `account` table. Off on previews as now. Automatic linking on a verified GitHub email; `trustedProviders` empty. Integration tests with a fake GitHub: a verified email links to the existing verified account; an unverified GitHub email doesn't link.

**10. feat(accounts): sign in with Google and Microsoft, with safe linking.** Google, and Microsoft with `tenantId: "common"`. Microsoft maps every profile to `emailVerified: false`. The hook that removes the password and ends sessions when linking onto an unverified account (`requireLocalEmailVerified: false`). Integration tests for both guards: (a) Microsoft with the same, verified-looking email as an existing account answers `account_not_linked` and creates no account row; (b) an email-and-password account that never verified, then Google with that email: one user, the Google account linked, no password account left, the old password refused, its sessions ended, the email now verified. Also: Google with a verified email links to a verified account.

**11. feat(accounts): your sign-in methods in Settings.** List the methods, connect one (`linkSocial`), disconnect one (the last is refused). Delete account through Better Auth with our cleanup in a hook (memberships, hidden players, stored site admins); the export lists the methods. Replaces `DELETE /backend/auth/github`.

**12. feat: security headers on every page.** CSP (per the Next.js 16 guide), `frame-ancestors 'none'`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options`, in `next.config.ts` or `proxy.ts`. An e2e check reads them on a page and an API route.

**13. docs(accounts): accounts docs after Better Auth.** `docs/accounts.md` rewritten for Better Auth, `docs/github-sign-in.md` becomes a guide for all three providers, CLAUDE.md's Authentication section and env vars, the README's sample accounts.

## Owner's decisions

Answered 2026-12-16:

1. **Neon Postgres:** yes.
2. **Email:** from `noreply@ponghub.no` (the root domain) through Resend, not a subdomain. Merge into an existing SPF record, never two.
3. **Providers at launch:** email and password, Google, Microsoft and GitHub. No Facebook or Apple.
4. **Microsoft app:** in the owner's own personal Entra directory, for any Microsoft account (personal and any organization).
5. **Same email from two methods:** link automatically when the provider verified the email, only for Google and GitHub, never Microsoft; if the existing account's email is unverified, its password is removed on link.
6. **Previews:** a Neon branch per preview if free, otherwise one shared preview database. Found: not workable on the free plan (see Preview deploys), so one shared preview database.

## Sources

All read on 2026-12-16.

- Better Auth: [database](https://www.better-auth.com/docs/concepts/database), [session management](https://www.better-auth.com/docs/concepts/session-management), [Next.js](https://www.better-auth.com/docs/integrations/next), [email and password](https://www.better-auth.com/docs/authentication/email-password), [users and accounts (linking)](https://www.better-auth.com/docs/concepts/users-accounts), [Microsoft](https://www.better-auth.com/docs/authentication/microsoft), [rate limit](https://www.better-auth.com/docs/concepts/rate-limit), [organization](https://www.better-auth.com/docs/plugins/organization), [Have I Been Pwned](https://www.better-auth.com/docs/plugins/have-i-been-pwned), [security advisories](https://github.com/better-auth/better-auth/security), [security release 2026-11-03](https://better-auth.com/blog/security-release-2026-11-03), [Redis adapter proposal](https://github.com/better-auth/better-auth/issues/9332), npm `better-auth` 1.7.30 (2026-12-12) and its source (`dist/oauth2/link-account.mjs`, `@better-auth/core` social providers)
- Ownership: [Vercel acquires Better Auth (2026-07-07)](https://vercel.com/blog/vercel-acquires-better-auth), [Auth.js is now part of Better Auth (2025-09-26)](https://github.com/nextauthjs/next-auth/discussions/13252), [Databricks and Neon (2025-05-14)](https://www.databricks.com/blog/databricks-neon)
- Auth.js: [security update July 2026](https://better-auth.com/blog/security-update-july-2026), [Credentials provider](https://authjs.dev/getting-started/authentication/credentials), npm `next-auth` dist-tags
- Neon: [pricing](https://neon.com/pricing), [plans (branch limits)](https://neon.com/docs/introduction/plans), [regions](https://neon.com/docs/introduction/regions), [Vercel-managed integration (preview branches)](https://neon.com/docs/guides/vercel-managed-integration), [Vercel Marketplace](https://vercel.com/marketplace/neon)
- Resend: [pricing](https://resend.com/pricing), [domains](https://resend.com/docs/dashboard/domains/introduction), [regions](https://resend.com/docs/dashboard/domains/regions), [create domain (record shapes)](https://resend.com/docs/api-reference/domains/create-domain), [when a domain won't verify](https://resend.com/docs/knowledge-base/what-if-my-domain-is-not-verifying)
- DNS: `nslookup` of `ponghub.no` TXT and MX, 2026-12-16 (none found)
- Clerk: [pricing](https://clerk.com/pricing), [security (no data residency)](https://clerk.com/security), [DPA](https://clerk.com/legal/dpa)
- WorkOS: [pricing](https://workos.com/pricing), [integrations](https://workos.com/docs/integrations), [DPA](https://workos.com/legal/data-processing-addendum)
- Microsoft: [External ID overview](https://learn.microsoft.com/en-us/entra/external-id/customers/overview-customers-ciam), [supported features](https://learn.microsoft.com/en-us/entra/external-id/customers/concept-supported-features-customers), [pricing](https://www.microsoft.com/en-us/security/pricing/microsoft-entra-external-id), [data residency](https://learn.microsoft.com/en-us/entra/fundamentals/data-residency)
