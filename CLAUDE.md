# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Next.js API Reference

**Important:** Your training data for Next.js APIs may be outdated. This project uses Next.js 16 (App Router). Before using any Next.js API, read the docs bundled with the installed version in `client/node_modules/next/dist/docs/01-app/`. They always match `package.json`, so they stay correct across upgrades. File numbering changes between versions, so search by name (e.g. `ls client/node_modules/next/dist/docs/01-app/01-getting-started/`).

Most relevant here: `01-getting-started/` (server and client components, fetching data, route handlers), `02-guides/` (authentication, backend-for-frontend, forms, caching), and `03-api-reference/` (directives, functions such as `cookies`/`headers`/`redirect`, `next.config.js`).

`next dev` writes `client/AGENTS.md` (pointing at the same docs) and `client/CLAUDE.md`. Both are committed so the working tree stays clean.

## Theme System

Before adding any color, font, or design token to a component, read **`client/THEME.md`**. It covers the full token architecture, when to use each semantic class, chart theming, and how to retheme the site in one line. Never write raw `oklch()`, `#hex`, or `bg-zinc-*` values directly in components.

## Design Rubric

Before writing UI or user-visible copy, read **`docs/design-rubric.md`**: layout, typography, terminology, tone of voice, empty/loading/error copy and the banned AI-slop patterns, each backed by an owner correction. The copy rules marked [lint] are enforced by `ponghub/ui-copy` (`client/eslint-rules/ui-copy.mjs`) in `pnpm lint` and the post-edit hook.

**`docs/design-principles.md`** adds what good looks like: the owner's decisions on density, numbers, phone tables, tap targets and wide screens, and what each layout measurement means.

## Design Reviews (Impeccable)

Design work and reviews use **Impeccable** (`.claude/skills/impeccable/`, https://impeccable.style), the standard since #320. `/impeccable critique <page>` scores a page against Nielsen's heuristics, runs its detector in the browser and lists findings with fixes (it saved the Leaderboard critique that became #309); `/impeccable audit`, `polish`, `layout`, `typeset`, `clarify` and the rest are its other commands (`/impeccable` with no argument lists them). It reads **`PRODUCT.md`** (users, purpose, principles) for product context, together with the files above. The owner's decisions in `docs/design-principles.md` win over its suggestions. Its hooks run the detector after edits to UI files and a deeper pass when Claude finishes (see Agent Hooks). Critique snapshots go to `.impeccable/critique/` on your machine (Impeccable gitignores them), so later runs there show a trend. Pin the version when updating: `npx impeccable@<version> install --providers=claude --scope=project`.

## Project Overview

PongHub is a table tennis match tracking app. Players record matches, and the system calculates ELO-based ratings per season. Built with Next.js 16 (App Router), backed by Vercel KV (Upstash Redis).

## Commands

All commands run from the `client/` directory using `pnpm`:

```bash
pnpm dev                    # Dev server on this worktree's port (main checkout: :3000), seeds its Redis namespace if empty
pnpm redis:up               # Start local Redis via Podman or Docker (run this before pnpm dev)
pnpm redis:seed             # Seed sample data into local Redis (a sample league with Norwegian names, plus accounts and a second league, password ponghub-seed, see README; local only; -- --dataset stress|empty for awkward or no data)
pnpm redis:seed:preview     # Seed preview:* keys in production Upstash (see Redis Environments below)
pnpm test:unit              # Vitest: unit + integration projects
pnpm test:unit:watch        # Watch mode
pnpm test:e2e               # Playwright e2e against a production build of the current code, rebuilt only when app code changed (PLAYWRIGHT_DEV=1: dev server)
pnpm test:e2e:ui            # Playwright interactive UI mode
pnpm test:e2e:accounts      # e2e of the account UI (tests/e2e/accounts/) against a build with the accounts toggle on
SMOKE_BASE_URL=https://… pnpm test:smoke   # Read-only smoke test of a deployed app (see Preview smoke test)
pnpm test                   # Run both unit and e2e
pnpm test:a11y              # pa11y-ci WCAG AA checks against a running app (needs PA11Y_CHROME_PATH, see THEME.md)
pnpm theme:preview          # Screenshot every theme → test-results/theme-previews/index.html
pnpm test:visual            # Visual regression vs the committed Linux baselines (skips on Windows/macOS, see Testing)
pnpm test:layout            # Layout checks: every route × 5 viewports × 3 datasets, nothing off-screen/clipped/overlapping (any OS)
pnpm design:shots           # Screenshots + layout measurements with the stress and empty datasets → client/design-shots/ (optional; reviews use Impeccable)
pnpm voice:eval             # Score Azure speech set-ups on recorded clips in client/voice-clips/ (see docs/voice-recording.md)
pnpm voice:review           # Listen to the clips voice:eval got wrong and fix, keep or delete them (local page)
pnpm build:prod             # The production build e2e and visual share, if its inputs changed (scripts/prod-build.mjs)
pnpm lint                   # ESLint, zero warnings allowed (includes the architecture and copy rules below)
pnpm verify                 # Before pushing: lint, typecheck, unit (coverage), then build, e2e (also with the accounts toggle on), and layout checks for the pages the change affects (--full: all)
```

### Parallel worktrees

Every git worktree gets its own dev port and Redis namespace (`scripts/worktree-env.mjs`), so several agents can run `pnpm dev` and `pnpm test:e2e` at once:

| Checkout | Port | Redis key prefix |
|----------|------|------------------|
| Main checkout | 3000 | _(none)_ |
| Linked worktree | 3100–3899, hashed from its path (printed on start) | `wt-<folder>:` |

`PORT` (or `pnpm dev -- --port N`) and `PONGHUB_KEY_PREFIX` override them. `pnpm test:e2e` serves the production build on the dev port + 1000 (`scripts/e2e-server.mjs`) and visual regression on + 2000, so both run next to the worktree's dev server and each other. They share one build (`scripts/prod-build.mjs`): it is reused while its inputs (everything in `client/` except `tests/`, `scripts/`, docs and test configs, plus `.env*` and `NEXT_PUBLIC_*`) are unchanged, a lock stops two runs in a worktree building at once, and a rebuild waits until this worktree's e2e/visual server has stopped and no layout or design-shots run is using the build (they register in `node_modules/.cache/ponghub-build-holders/`, `scripts/build-holders.mjs`). `NEXT_PUBLIC_*` toggles are inlined at build time, so `pnpm test:e2e:accounts` (`playwright.accounts.config.ts`) has a second build with `NEXT_PUBLIC_TOGGLE_ACCOUNTS=true` in `.next-accounts` (`accountsBuildEnv` in `prod-build.mjs`, `PONGHUB_DIST_DIR` in `next.config.ts`), with its own stamp and lock, served on the dev port + 4000 with the Redis prefix `<worktree prefix>accounts:` (`e2e-server.mjs --accounts`), which it clears on every start, so a second run within the hour doesn't hit the sign-up limit (`scripts/clear-redis-prefix.mjs`). Its browser uses `localhost`, not `127.0.0.1`: the account routes' same-origin check compares `Origin` with `request.url`, which `next start` builds from its own hostname. The main e2e run stays toggle-off, like production. Layout checks and design shots start their own servers on free ports, one per dataset, with a per-run Redis prefix (`<worktree prefix>design-<pid>-<dataset>:`) deleted afterwards, so any number run at once. At most `PONGHUB_BUILD_SLOTS` (default 3) builds run at once across the machine. The rest queue instead of slowing each other into timeouts. pa11y and the theme preview target the dev port, so `reuseExistingServer` only ever finds this worktree's server. When `.env.local` has no `PONGHUB_SHARED_SECRET`, `pnpm dev` and Playwright both use `ponghub-local` (local only), so auth behaves like production and e2e can log in. A fresh worktree needs `pnpm install`, a copy of `.env.local`, and Redis running (`pnpm redis:up`, shared by all worktrees).

**Load on the laptop.** Each tool is capped below Playwright's and Next's one-per-core defaults, which on a 20-thread laptop only made runs contend: `next build` uses 4 workers (`experimental.cpus`), e2e 4, layout checks and design shots 4 locally (CI keeps its defaults). `pnpm verify` runs its browser steps (e2e, layout checks) in one of `PONGHUB_BROWSER_SLOTS` (default 1) machine-wide slots, so verifies in different worktrees take turns with their browsers instead of filling memory together (see docs/agent-team.md, Capacity). On Windows, `pnpm verify`, the Playwright runs and agents started by `agent-worktree.sh` keep the laptop out of Modern Standby while they run (`scripts/keep-awake.mjs`): locked with the screen off, Windows otherwise freezes them until someone unlocks. `PONGHUB_KEEP_AWAKE=0` turns it off. Stopping a shell or an agent on Windows leaves its servers running; `agent-worktree.sh remove` stops a worktree's leftover processes first (`scripts/kill-worktree-processes.mjs <dir>`, usable on its own).

**.env.local** is gitignored and never committed. It must exist in client/ for the app to start locally. Git worktrees do not inherit it — copy it explicitly:
```powershell
Copy-Item <main checkout>\client\.env.local -Destination path\to\worktree\client\.env.local -Force
```

Run a single test file:
```bash
pnpm test:unit -- tests/unit/elo.test.ts
```

## Architecture

**Data flow:** Browser → `/backend/*` Route Handlers → Service Layer → KvStorage → Redis

The `/backend/*` API routes are a Backend-for-Frontend (BFF). All Redis access is server-only.

**League-scoped routes (#265, #323).** Every league route (matches, matchup, players, seasons, stats, tournaments, reads and writes) exists twice, built from one handler in `lib/server/routes/<area>.ts` given a `GroupScope`:
- `/backend/...` uses `legacyScope` (`lib/server/routes/scope.ts`): the legacy league, exactly as before leagues, toggle on or off. Production's pages use these.
- `/backend/league/[league]/...` uses `leagueScope` (`lib/server/routes/leagueScope.ts`): 404 while the `accounts` toggle is off; `[league]` is the league's **id** (leagues have no slug), `legacy` (`LEGACY_LEAGUE_ID`) is the legacy league (the same data as `/backend/...`), any other id is its registry record's `g:<id>:` namespace, an unknown id is 404. Reads stay public. Writes go toggle (404) → credentials (401) → league (404) → role in that league (403, `requireGroupRole`) → parse → `withWriteLock(write, group)`.
- A route file is one line, `export const { GET, POST } = matchesRoute(legacyScope)`. A new league route gets both files and its handler takes the league from the scope, never a default; the auth sweep fails until the twin exists and both are classified. `leagueRoutes.test.ts` checks tenant isolation (a league's data never shows in another league or the legacy one).

**League-scoped pages (#266, #323).** The league pages mirror the routes: each page has one implementation at its old URL (`app/players/page.tsx`), and `app/league/[league]/players/page.tsx` re-exports it. The page reads its league with `pageLeague(params)` (`lib/server/pageLeague.ts`): no `league` param (the old URLs) is the legacy league, exactly as before, toggle on or off; under `/league/[league]/` it is 404 while the `accounts` toggle is off, `legacy` is the legacy league, another id its league and an unknown id 404 (the league layout checks the same first). In the browser the URL is the one source of the current league (`lib/leaguePaths.ts`, `components/league/useLeague.ts`): `useLeagueId()` reads it, `useLeagueHref()` keeps links inside the league, `useLeagueApi()` points fetches and writes at `/backend/league/<id>` (`/backend` on the old URLs) and the shell's "active" checks use `useLeaguePath()`. A new league page gets its twin under `app/league/[league]/`, takes its league from `pageLeague`, and builds links and fetches with those hooks. **The combined Leaderboard (#333):** with the toggle on, `/` is not the legacy league's Leaderboard but every league's players in one table (`app/(leaderboard)/CombinedLeaderboard.tsx`), each with their own league's rating, a League column (under the name on phones) and their links inside their league; `/league/legacy` is the legacy league's Leaderboard. Each league's rows are built by the same `leagueLeaderboard()` (`lib/leaderboardSeason.ts`) as its own page, then ranked together (`lib/server/combinedLeaderboard.ts`, also `GET /backend/leaderboard`, public, 404 with the toggle off). Signed in but in no league, the invite code field sits above it (`JoinLeaguePrompt`). The other old URLs stay the legacy league's until #334. Voice recording (`/match/voice`) stays legacy-only until its API has league twins (#301): inside a league it isn't offered (`legacyOnly` in `navItems.ts`). The old URLs don't redirect yet, and the league pages aren't in the visual, layout, smoke or pa11y suites (#270); the toggle-on accounts e2e covers them (`tests/e2e/accounts/league-pages.spec.ts`).

**Leagues in code (#323).** Users and URLs say league; below the routes the server and storage still say group: `GroupRef`, `groupRef`, `LEGACY_GROUP` (`lib/server/groups.ts`), `GroupRegistry`, `GroupService`, `groupAdmin.ts`, `requireGroupRole`, `GroupScope`, `GroupRole`, memberships stored as `{groupId, role}`, and the keys `groups`, `g:<id>:` and `auth:group-members:<id>`. Renaming those would mean a storage migration and would blur with tournament groups, which are a different thing. API responses and error messages say league (`{league}`, `{leagueId}`, "League not found").

**Path alias:** `@/*` maps to `client/*` — use it for all imports within the app.

**Dev bundler:** Turbopack is the Next.js default; `next.config.ts` does not override it.

### Key Directories (`client/`)

| Path | Purpose |
|------|---------|
| `app/backend/` | API route handlers (auth, matches, players, seasons, tournaments, matchup, admin); the league routes again per league under `app/backend/league/[league]/`; leagues themselves (create, join, invite, members) under `app/backend/leagues/` |
| `app/league/[league]/` | The league pages per league id (#266, #323): one-line re-exports of the legacy pages, plus a layout that 404s unknown ids and the toggle off |
| `components/settings/` | The settings pages (#325): `SettingsFrame` (side menu from `lg`, list then section below, focus to the section heading), the sections' building blocks (`parts.tsx`: rows, badges, the inline confirm) and your own and the site's sections under `/settings`; a league's settings (#326) reuse the frame from `league/` (`LeagueSettingsShell`, General, Members, Invite code) |
| `components/league/` | `useLeagueId`, `useLeagueHref`, `useLeagueApi`, `useLeaguePath`: the current league, from the URL; `LeagueSwitcher` in the header (#267) |
| `lib/server/routes/` | The league route handlers, shared by `/backend/...` and `/backend/league/[league]/...` (`scope.ts`, `leagueScope.ts`: how a route gets its league) |
| `app/` | Next.js page routes (match, players, standings, history, tournament) |
| `lib/server/` | Server-only code — services, storage, auth |
| `lib/server/services/` | Business logic: `players`, `matches`, `seasons`, `tournaments` |
| `lib/server/services/factory.ts` | Creates service instances; use this to get services, not direct instantiation |
| `lib/server/storage.ts` | KV abstraction layer (wraps Redis/Upstash) |
| `lib/server/auth.ts` | HMAC-SHA256 token generation & validation |
| `lib/server/accounts/` | User accounts (#257): `passwords.ts` (Argon2id from `node:crypto`, scrypt fallback, PHC strings, `needsRehash`), `tokens.ts` (v2 session tokens carrying the user id and token version, HMAC-SHA256 under HKDF keys per purpose; never RSA/ECDSA), `storage.ts`, `users.ts`, `session.ts` (cookies, same-origin check, current user), `attempts.ts` (sign-in limits), `github.ts` and `githubAccounts.ts` (sign in with GitHub), `siteAdmins.ts` and `siteAdminService.ts` (site admins from the env and Redis), `selfService.ts` (your own account: export, delete) and `permissions.ts` (`requireRole`, the role table, the backup token). See Authentication |
| `lib/elo.ts` | ELO rating calculation (pure, client-importable) |
| `lib/types.ts` | Shared domain types across client and server |
| `lib/config.ts` | App-wide constants: initial rating (400), K-factor bounds, tier thresholds |
| `lib/featureToggles.ts` | Feature flag system (reads from env/storage) |
| `lib/ratingTiers.ts` | Maps ELO ratings to named tiers (e.g. Bronze, Silver) |
| `lib/playerStats.ts` | Analytics helpers: win rates, streaks, head-to-head, insights |
| `lib/tournament*.ts` | Tournament rules: groups and standings, knockout bracket, series (pure, client-importable) |
| `components/voice/`, `lib/voice/`, `lib/server/voice/` | Recording a match by voice on the wall tablet (`/match/voice`, full screen like the TV display): the recorder, the rules that read "Aksel slo Marius 11-6", and the Azure Speech and Azure OpenAI calls. `/match/voice/collect` (local only) collects test clips from many speakers. See `docs/voice-recording.md` |
| `components/tournament/display/` | The tournament on a TV (`/tournament/<id>/display`): no site header, nav or screensaver (`FULL_SCREEN` in `AppShell.tsx`), the board scaled to fill the screen, new results fetched every 10s |
| `lib/env.ts` | Typed env var parsing with defaults |
| `lib/changelog.ts`, `lib/changelogEdits.ts` | The What's New page's entries, built from the git history (see Changelog) |
| `features/` | Domain logic: `matches/` (payload/rules), `players/` (record utils) |
| `components/ui/` | shadcn/ui component library (new-york style, neutral base) |
| `eslint-rules/` | Local ESLint rules (`ui-copy.mjs`, see docs/design-rubric.md) |
| `scripts/` | Standalone seed scripts (`seed-local-redis.mjs` with the datasets in `seed-data.mjs`, `seed-preview-upstash.mjs`; accounts and leagues in `seed-accounts.mjs`, stored by `seed-writer.mjs`) and test/build tooling |
| `tests/unit/` | Vitest unit tests: pure logic, components, the rating oracle, toolchain checks |
| `tests/integration/` | Every API route over an in-memory Redis (see Testing below) |
| `tests/fixtures/` | Shared test-data builders (`makePlayer`, `makeSeason`, ...) |
| `tests/e2e/` | Playwright tests, one spec per area; shared fixtures in `tests/e2e/support/` |
| `tests/visual/` | Visual regression (`playwright.visual.config.ts`): every route × desktop/mobile × theme, baselines in `__screenshots__/` |
| `tests/design/` | Layout checks (`layout.spec.ts`, `playwright.layout.config.ts`) and design shots (`shots.spec.ts`, `playwright.design.config.ts`); the page route list (`routes.mjs`) and the in-page measurements (`inspect.ts`) |

### Services

- **KvStorage** — thin Redis abstraction, no caching
- **PlayerService** — Loads/normalizes players; aggregates season stats from match history
- **MatchService** — CRUD for matches; generates sequential IDs; triggers player updates
- **SeasonsService** — Active/historical season management; per-season MMR settings
- **TournamentService** — Knockout and groups + knockout tournaments: seeding, byes, round advancement, filling the knockout from the group tables. The rules are pure, client-importable functions in `lib/tournamentGroups.ts` (groups, round robin, standings), `lib/tournamentKnockout.ts` (bracket, seeding) and `lib/tournamentSeries.ts` (deciding a best-of series); the service wires them to storage

### Authentication

Custom HMAC-SHA256 token auth: user submits shared secret → POST `/backend/auth/login` → server signs token → client stores in `localStorage`, sends as `X-Ponghub-Token`. Login allows 10 wrong codes per IP in 15 minutes (counted from the first), then answers 429 with `Retry-After` until the window ends; a correct code clears the count (`lib/server/services/loginAttempts.ts`, a Redis counter). All write endpoints (and `GET /backend/admin/export`) call `requireRole(request, group, action)` (`lib/server/accounts/permissions.ts`) before parsing; with the `accounts` toggle off (production) it is exactly `requireAuthToken()`: the shared-code token or 401, never 403, no cookies. Reads are unauthenticated. Auth is disabled when `PONGHUB_SHARED_SECRET` is unset.

**Backup token.** `PONGHUB_BACKUP_TOKEN` (a long random value, at least 32 characters; shorter values are ignored) is accepted only by `GET /backend/admin/export`, as `Authorization: Bearer <token>`, compared in constant time, whatever the toggle. It's additive, so the owner can switch the nightly backup over before accounts ship. `kv-backup.yml` uses the `PONGHUB_BACKUP_TOKEN` GitHub secret when it exists and otherwise logs in with the shared code as before.

**User accounts (#257, behind the `accounts` toggle, off in production).** With `NEXT_PUBLIC_TOGGLE_ACCOUNTS=true`:
- **Routes:** `POST /backend/auth/signup` (`{email, password, name, inviteCode?}`), `POST /backend/auth/signin`, `POST /backend/auth/signout` (`?everywhere=1` raises the user's token version, ending every session) and `GET /backend/auth/session` (`{user}` or `{user: null}`). Sign-up, sign-in and session all show the user as `{id, name, email, siteAdmin, memberships: [{leagueId, name, role}]}` (`GroupService.sessionUser`), never a hash or invite code. With the toggle off they answer 404.
- **Leagues (#262, #323):** the registry is one global list, still stored as `groups` (`lib/server/groupRegistry.ts`, saved under `groups:lock:writes`), of `{id, name, keyPrefix, inviteCode, createdAt}`. Leagues have no slug: URLs use the id. A record stored with a `slug` (before #323) still loads; the slug is ignored and not saved again. The legacy league (id `legacy`, `LEGACY_LEAGUE_ID` in `lib/leaguePaths.ts`, named Tromsø) exists even when the list doesn't mention it, so nothing is written on deploy; until its record has an invite code, `PONGHUB_SHARED_SECRET` is its code. Loading refuses a record whose `keyPrefix` isn't `""` for the legacy id or `g:<id>:` for any other. `POST /backend/leagues {name}` is for site admins (401 signed out, 403 otherwise): the name is trimmed, 1 to 60 characters, and a name another league has (case-insensitive) is 400 `There's already a league called <name>`. It picks a random id and invite code, starts season 1 in the league's namespace under that league's lock, makes the creator its admin and answers 201 with `{league}`, invite code included (its creator is its admin and shares it). `POST /backend/leagues/join {code}` (signed in) adds a `member` membership, or keeps the role the user already has. A wrong code is 400 `Wrong invite code` at join and at sign-up (where no account is created), and never names a league.
- **Memberships** live on the user record, stored as `memberships: [{groupId, role: "admin" | "member", playerId?}]` (shown to the browser as `{leagueId, name, role}`); records from before groups load with `[]`.
- **Accounts and players (#332)** (`lib/server/accounts/playerLinks.ts`): a membership's `playerId` is the league player the account plays as, one player per account per league and one account per player; the player has the account's name (numbered when another player has it, `freePlayerName` in `lib/listedPlayers.ts`). Joining (invite code at sign-up or `POST /backend/leagues/join`) creates a linked player named after the account; creating a league gives its creator none. `PUT /backend/leagues/[league]/members/[userId]/player {playerId}` links a member to one of the league's players (league admins and site admins, the members routes' checks): the player takes the account's name, the member's current player is deleted, and the link is 409 if that player has matches or another member holds the picked one. `POST` on the same route gives a member with no player a new one named after them (201, 409 if they have one). `PATCH /backend/auth/me` renames the account's players in every league, under each league's lock (the account lock is always taken first). Members list each member's `player: {id, name} | null`. Leaving, being removed or deleting the account sets the player's `hidden: true` (normalized on load, saved only when true, so nothing changes with the toggle off): it stays in history, matches, ratings and tournaments, but the Leaderboard (`buildLeaderboardRows`), the Players page and the pickers (`listedPlayers`, `PlayerSearchSelect` unless already picked) leave it out. Linking it again shows it. The UI is League settings > Members (`PlayerLinkPanel.tsx`).
- **Managing a league (#264):** `GET`/`POST /backend/leagues/[league]/invite` (`[league]` is the id) reads the league's invite code or rotates it to a new random one (`{inviteCode, sharedCode}`); the old code then fails at join and sign-up. The legacy league shows `PONGHUB_SHARED_SECRET` (`sharedCode: true`) until its first rotation, which stores its record (`GroupRegistry.update`) with its own code, after which the shared code no longer joins it (it still signs in to the old login until #270). `GET /backend/leagues/[league]/members` lists `{userId, name, email, role}` (`email` is null for accounts made with GitHub); `PUT /backend/leagues/[league]/members/[userId] {role}` changes a role, `DELETE` removes a member (`lib/server/accounts/members.ts`). All are for the league's admins and site admins, except that members may remove themselves. Checks run in this order (`lib/server/groupAdmin.ts`): toggle 404, session 401, same origin for writes 403, unknown id 404, role 403; a userId not in the league is 404. **A league always keeps an admin:** demoting or removing its last admin (themselves included) is 409. `PATCH /backend/leagues/[league] {name}` renames a league (league admins and site admins, the same checks and name rules as creating one; the legacy league's first rename stores its record) and answers `{league: {id, name}}`; `DELETE /backend/leagues/[league] {confirm}` (#326) is for site admins only (403 for league admins), 409 for the legacy league, 400 unless `confirm` is the league's name, then removes the registry record, the league's `g:<id>:` keys, its member index and every membership (204). The sweep lists the PATCH in `ACCOUNT_WRITES` and the DELETE in `SITE_ADMIN_ROUTES`.
- **Site admins (#324)** are the accounts in `PONGHUB_SITE_ADMINS` plus the ones stored in Redis (`auth:site-admins`: `[{userId, addedBy, addedAt}]`, saved under `auth:lock:writes`); `isSiteAdmin()` (`lib/server/accounts/siteAdmins.ts`) is async and checks both. The env lists `user:<account id>` and `github:<numeric GitHub id>` entries only (email addresses are ignored, because email sign-up is unverified); those are always site admins and the API can't remove them. The site admin routes (`lib/server/accounts/siteAdminService.ts`) check toggle 404, session 401, same origin for writes 403, site admin 403: `GET /backend/admin/site-admins` lists `[{userId, name, email|null, fromEnv}]` (env entries resolved to accounts; entries with no account yet are left out), `POST /backend/admin/site-admins {userId}` stores an existing account (404 unknown, idempotent, nothing stored for an env admin), `DELETE /backend/admin/site-admins/[userId]` removes a stored one (404 if not a site admin; 409 `Set on the server` for an env admin with nothing stored; removing yourself is 409 unless the env keeps you a site admin), `GET /backend/leagues` lists every league `[{id, name, members, createdAt|null}]` (the legacy one first, `createdAt` null until its record is stored), and `GET /backend/admin/accounts?q=` lists up to 20 accounts `{id, name, email|null}` whose name or email contains `q`, for the add form.
- **Your own account (#324)** (`lib/server/accounts/selfService.ts`, `UserService`), checked toggle 404, session 401, same origin for writes 403: `GET /backend/auth/me` answers `{user, signInMethods, github: {login}|null, soleAdminOf: [leagueId]}` for the settings pages; `PATCH /backend/auth/me {name}` renames (trimmed, 1 to 60 characters) and answers `{user}`; `GET /backend/auth/me/export` downloads `ponghub-account.json` (`{exportedAt, account: {id, name, email, github: {id, login}|null, createdAt, siteAdmin}, signInMethods, leagues: [{id, name, role}]}`, never a hash or invite code; matches come with the account-to-player link); `DELETE /backend/auth/me {confirm}` deletes the account when `confirm` is its name (400 otherwise), 409 `Make someone else admin of <league> first` while it's a league's only admin and 409 when it's the site's last site admin, then removes the record, the email and GitHub indexes, every membership, its place in `auth:users` and `auth:site-admins`, and clears the cookie (204; every other session ends too, since its user is gone); `DELETE /backend/auth/github` disconnects GitHub (404 if none, 409 when the account has no password, so GitHub is its only way to sign in).
- **Session:** a v2 token (`lib/server/accounts/tokens.ts`), signed only with `PONGHUB_AUTH_SECRET` (never the shared code, which every player knows, #280; without it the account routes answer 503), in an HttpOnly, `SameSite=Lax` cookie: `__Host-ponghub_session` with `Secure` over HTTPS, `ponghub_session` on plain-HTTP localhost. Route handlers read `Cookie` and write `Set-Cookie` themselves (not `next/headers`), so they run the same in integration tests.
- **Cross-site requests:** the three POSTs refuse them with 403 unless `Origin` matches the request URL, its `Host` or `X-Forwarded-Host` (so `127.0.0.1` and proxies work, #280), or `Sec-Fetch-Site` is `same-origin`.
- **Attempt limits:** sign-in counts wrong passwords against the IP (the same counter as wrong codes) and against the email, 10 each per 15 minutes. An unknown email is checked against a decoy hash, so it takes as long as a wrong password. Wrong invite codes count against the IP (`invite-failures:ip:<ip>`, at join and sign-up) and the account (`invite-failures:user:<id>`), 10 each per 15 minutes; a right code clears neither. Each IP gets 10 sign-ups an hour (`signups:<ip>`), since each costs an Argon2 hash (`lib/server/accounts/limits.ts`). All answer 429 with `Retry-After`.
- **Sign in with GitHub (#268),** hand-written (`lib/server/accounts/github.ts`, `githubAccounts.ts`), on only when `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` are set and never on preview deploys (their URLs change, so GitHub can't call them back); otherwise both routes answer 404. `GET /backend/auth/github/start?returnTo=/path` puts a random state, a PKCE verifier (S256) and `returnTo` in a signed 10-minute `ponghub_oauth` cookie (its own HKDF purpose, `oauth-state`, so it's never accepted as a session or the reverse) and redirects to GitHub. `returnTo` must be a path with one leading `/`; anything else becomes `/`. `GET /backend/auth/github/callback` checks `state` against the cookie in constant time (400 otherwise), clears the cookie whatever happens, exchanges the code with the secret and verifier, reads `GET https://api.github.com/user`, signs in to the account with that **numeric GitHub id** (created on first sign-in, no password or email) and redirects to `returnTo`. GitHub failures answer 502 and a cancel 400, with no session. The callback is a top-level navigation from github.com, so it can't check `Origin`; state and PKCE protect it. An email account with the same address is never signed in to or linked automatically. `start?link=1` (needs a session) attaches GitHub to the signed-in account instead; 409 if that GitHub account belongs to someone else. `GET /backend/auth/status` adds `methods: ["password", "github"?]` while accounts are on. Setting up the OAuth apps: `docs/github-sign-in.md`.
- **Storage:** accounts are global, not per league: `auth:user:<id>`, `auth:email:<email>`, `auth:github:<github id>`, the member index `auth:group-members:<groupId>` (the league's user ids, in join order), the account index `auth:users` (every account's id, for the site admins' account picker; accounts from before it are found through the member indexes until their next save) and `auth:site-admins`, saved under `auth:lock:writes` (`lib/server/accounts/storage.ts`). `saveUser()` updates the member index of every league the user joined or left, so it can't drift from the memberships, and adds the user to `auth:users`; `deleteUser()` takes them out of all of them. Nothing scans for users. Accounts made with GitHub have no `email` or `passwordHash`; email sign-in refuses them as a wrong password.
- **UI (#267):** with the toggle on, `AuthControls` shows `components/auth/AccountMenu.tsx` (Sign in, or once signed in a menu with the name: a dropdown from `lg`, a bottom sheet below) and the sign-in dialog (`AuthDialog` → `AccountDialogBody`) has two tabs, Account (sign in or create an account) and Access code (only in the legacy league, see Writes from the browser). A write gate in the legacy league opens it on Access code, the header's Sign in on Account. Create account takes an optional invite code, which joins that league. Keyboard (#298): errors show under the field at fault, which takes focus (`FieldError.tsx`, `formErrors.ts`); closing the dialog returns focus to what opened it, or to the header's control when signing in or out replaced it (`focusReturn.ts`). Sign out ends the account session and forgets the access code on this device. `AccountProvider` (`AccountContext.tsx`) reads `GET /backend/auth/session` (the user with `siteAdmin` and `memberships`); nothing account-related goes in `localStorage`. With the toggle off none of it renders or fetches, and the dialog is the old "Enter access code". `AuthLayer` composes the providers and the dialog. The account menu's Settings opens `/settings` (#325, `app/settings/`, 404 with the toggle off; signed out it opens the sign-in dialog): Profile, Appearance (the theme picker, saved on this device; the footer keeps its picker for signed-out visitors), Your leagues, Privacy, and for site admins Site > Leagues and Site admins, each its own URL (`components/settings/sections.ts`). The skip link skips the side menu to the section heading. A league's settings (#326) live at `/league/<id>/settings` (General, Members, Invite code; `app/league/[league]/settings/`), for its admins and site admins; others see why they can't. They're reached from the switcher, Your leagues and Site > Leagues. Messages that outlive a navigation (deleting a league, making yourself a member) go through `components/settings/flash.ts`.
- **Writes from the browser (#267):** every write calls `useAuthGate().ensureAllowed(action)` first and sends `authHeaders`; the rules are the pure `decideWrite`/`writeHeaders` in `components/auth/writeAccess.ts`, reading the role table from `lib/permissions.ts` (the same `PERMISSIONS` the server enforces). Toggle off: the access code, exactly as before. Toggle on: a signed-in user's writes go with the session cookie alone, in the league of the URL; the access code is sent only in the legacy league (`/` URLs or `/league/legacy`), where it is an admin. Signed in without the role, the gate shows what role is needed ("Only league admins can do that") and sends nothing; signed out, it opens the sign-in dialog, on Access code in the legacy league and on Account elsewhere, where the dialog doesn't offer the code at all. A 401 to the cookie ends the account session in the browser and asks to sign in again (`sessionEnded`). The header's league switcher (`components/league/LeagueSwitcher.tsx`) lists the user's memberships and goes to the same page in the picked league (`switchLeagueHref` in `lib/leaguePaths.ts`: a league's own tournament or player falls back to its section, a page leagues lack to the Leaderboard; on a league's settings, the same section where the user is its admin, else its Leaderboard). Under the leagues it offers All leagues (`/`, the combined Leaderboard, #333; checked there) and, inside a league, League settings for its admins and site admins (#326).
- **Roles on writes (#263):** `requireRole()` checks in this order: authenticate (401), resolve the league (404; `/backend/...` uses `LEGACY_GROUP`, `/backend/league/[league]/...` the id's league through `requireGroupRole(request, resolve, action)`, #265), authorize in that league (403), then the route parses and takes `withWriteLock`. So a request without credentials is always 401. Credentials: a valid shared-code token acts as an admin of the legacy league (403 in any other league) and may also export, until #270 retires it; otherwise the session cookie's user, whose role is their membership in the league, or anything anywhere for a site admin. A cookie on an unsafe method must also pass `requireSameOrigin` (403); header tokens can't be sent cross-site. `PERMISSIONS` (`lib/permissions.ts`, shared with the browser's write gate) maps each action to the least role it needs: `member` for `match.record`, `match.update`, `tournamentMatch.record`; `admin` for `match.delete`, `player.create`/`update`/`delete`, `tournament.create`/`update`/`delete`; `siteAdmin` for `admin.export`. Without `PONGHUB_AUTH_SECRET` there are no accounts, so writes take the shared-code token exactly as with the toggle off (#287); only with neither secret set do they stay open, as before. The auth sweep classifies every write as `MEMBER_WRITES`, `ADMIN_WRITES`, `ACCOUNT_WRITES` (account and registry routes that check their own rules) or the site admin routes (`SITE_ADMIN_ROUTES`, #324) and fails for any unclassified route. Each league write is listed once and classified with its `/backend/league/[league]/` twin at the same level; the sweep fills `[league]` with `legacy` so role checks are reached, and checks the whole league tree answers 404 with the toggle off.

### Rating System

ELO variant in `lib/elo.ts`: initial rating 400 (configurable per season), base K-factor 64 scaled 1.0×–1.5× by score margin. **Ratings are recalculated on demand from full match history — not stored per player.**

**`docs/how-it-works.md`** explains the rating and tournament rules (ELO, the group draw, tie-breaks, who can change what) in plain language for players, so the owner can show nobody gets special treatment. A change to those rules updates it in the same PR.

## Testing

Tests are the contract agents work against. Pick the layer by what the behaviour is:

| Behaviour | Layer | Where |
|-----------|-------|-------|
| API behaviour: validation, auth, what a write changes, what a read returns | Integration | `tests/integration/` |
| Pure logic (rating maths, stats helpers) | Unit | `tests/unit/` |
| Browser flows, keyboard UX, rendering | e2e | `tests/e2e/` |
| A page's layout holds on every display and with awkward data (nothing off-screen, clipped or overlapping) | Layout | `tests/design/layout.spec.ts` |
| How a page looks (layout, spacing, theme tokens) | Visual | `tests/visual/` |

- **e2e tests own their data.** Import `test`/`expect` from `tests/e2e/support/fixtures.ts`, not `@playwright/test`. Each worker gets its own players (`players`), plus `record()` for matches and `loggedIn()` for the browser, so tests assert exact names, scores and ratings regardless of the seed or other tests. Players keep their matches across tests and runs, so derive expected records and ratings from what the API stored (`support/matches.ts`). Read-only stats pages (insights, compare, matchup) use the `rivalry` fixture: a fixed league (`support/rivalry.ts`) that global setup rebuilds before every run, so its numbers are exact. Seasons have no API, so `support/seasons.ts` writes them straight to Redis; always `restoreSeasons()` afterwards. The accounts e2e can't make a site admin (that's the server's env), so `support/leagues.ts` registers a test league and makes the account that joined it its admin, also straight in Redis. Those two are the only e2e files that know storage keys. A spec that changes global state (active season, settings), writes players, or needs an edit/delete to survive is named `*.serial.spec.ts` and runs alone after the parallel ones (until #140's fix lands). e2e has no retries; a flaky test is a bug to fix, not to retry.
- **UI behind the `accounts` toggle** is tested in `tests/e2e/accounts/` (`pnpm test:e2e:accounts`, its own toggle-on build and server; see Parallel worktrees), including its axe checks. The main e2e config ignores that folder and stays toggle-off. Each test signs up its own account (`league-pages.spec.ts` shares one for the file, to stay under the sign-up limit).
- **Integration tests go through HTTP only**, via `tests/integration/harness/` (`login()`, `api.post(...)`, `addPlayers`, `recordWin`, `ratings()`). Don't import services or storage in them. Only `harness/fakeRedis.ts` and `harness/seed.ts` know the storage format, so a storage rewrite touches those two files, not the tests.
- **The auth sweep** (`tests/integration/auth.test.ts`) finds routes from the file system. A new write route is checked for 401s automatically; a new public write must be added to `PUBLIC_WRITES` deliberately. Every other write must be in exactly one of `MEMBER_WRITES`, `ADMIN_WRITES`, `ACCOUNT_WRITES` or `SITE_ADMIN_ROUTES` (which also lists the site admin reads; reads that need a session go in `LEAGUE_ADMIN_READS`, `ACCOUNT_READS` or there), and the sweep checks members, league admins, site admins and users in no league get the right 403s (toggle on), and that the toggle off accepts only the shared-code token.
- **Rating oracle** (`tests/unit/ratingOracle.test.ts`) replays concluded seasons from `data_archive/` and must reproduce the ratings production stored. If it fails, rating behaviour changed. Don't edit the expectations.
- **Accessibility in browser flows** (`tests/e2e/a11y.spec.ts`, helper `tests/e2e/support/axe.ts`): axe-core checks WCAG 2.1 AA on every route and on open states (login dialog, comboboxes, validation errors, the desktop More menu, the phone More sheet, the info toast), on desktop and mobile viewports, failing on serious/critical violations. A new route or interactive widget gets an entry there. Known a11y bugs are `test.fail("KNOWN BUG: #<issue> ...")`; drop `.fail` when fixed. `pnpm test:a11y` (pa11y) remains the page-load check.
- **Layout checks** (`pnpm test:layout`) load every route on five viewports (320–1920px) with three datasets: `office`, `stress` (a 35-letter name, diacritics, 40 players, a player with no matches) and `empty`. They fail on content past the screen edge, horizontal page scroll, text clipped without an ellipsis or spilling out of its box, overlapping text or controls (a fixed or sticky bar only counts where it covers content for good: the header at the top of the page, the tab bar scrolled to the end), and (on touch viewports) axe `target-size` under 24px. A known violation is an entry in `KNOWN_BUGS` in `layout.spec.ts` (`"<viewport>/<dataset>/<page>": <issue>`, `*` for any segment, `{ issue, os: "linux" }` when only CI's fonts make it overflow), which marks that test `test.fail`. Remove the entry in the PR that fixes it. A new page route goes in `tests/design/routes.mjs`, which the visual suite shares.
- **Known bugs** are `it.fails("KNOWN BUG: ...")`. They pass while the bug exists and go red once it's fixed. When you fix one, drop `.fails` so the test guards the fix.
- **Test first** for new behaviour and bug fixes: write the failing test at the right layer, watch it fail for the right reason, then implement.
- Assert exact values and resulting state, not "was called" or "is truthy".
- Build test data with `tests/fixtures/builders.ts` so schema changes touch one file.

### Test ladder

Cheap checks run constantly. Expensive ones run when they can find something.

| Rung | When | What | Cost |
|------|------|------|------|
| Edit hook | A few seconds after a burst of edits, in the background | ESLint on the edited files; Claude is woken only on problems | 0s blocking (ESLint itself 7–25s on Windows, mostly start-up) |
| Stop hook | End of every agent turn that changed `client/` | Typecheck, lint of changed files, full Vitest | ~15–20s |
| Targeted e2e | While working on a flow | `pnpm test:e2e tests/e2e/<spec>` (reuses the build if only tests changed) | seconds + the spec |
| `pnpm verify` | Before every push | Lint, typecheck, unit (stops here on failure), then both builds (toggles as in production, and accounts on), the full e2e suite, the accounts e2e, and the layout checks for the pages the change can affect (`--full`: every page). The browser steps wait while another worktree's verify runs its own | 3–5 min |
| PR title (`pr-title.yml`) | Every PR, on open and title edits | The title is a conventional commit | seconds |
| CI (`ci.yml`) | Every PR push, drafts included, and `main` | Lint, typecheck, unit + integration with coverage | ~1 min |
| E2E (`e2e.yml`) | PRs ready for review, and `main`, when the change can affect the app | Build, pa11y, full e2e, the accounts e2e (its own toggle-on build), layout checks | ~8 min |
| Visual (`visual.yml`) | PRs ready for review, when the change can affect pixels | Screenshots of every route × viewport × theme | ~3 min |
| Preview smoke | Each Vercel preview deploy | Read-only checks against the deployment | seconds |

Open a PR as a **draft** while it's still changing, to get only the cheap tier. Marking it ready starts the browser tiers. Changes that only touch unit/integration tests or docs never start them. GitHub concurrency only cancels an older run of the same PR. Runs on `main` are grouped per commit, so merges never cancel or queue behind each other.

### Preview smoke test

`.github/workflows/preview-smoke.yml` runs on `deployment_status` (state `success`, environment starting with `Preview`) after Vercel deploys a preview. It checks out the deployed commit and runs `client/tests/smoke/preview.smoke.ts` via `playwright.smoke.config.ts` against the deployment URL (`SMOKE_BASE_URL`). The spec is **read-only** (GETs only, no clicks or form input), so it never writes to the preview's `preview:` Redis keys. Keep it that way. Per page route it checks: HTTP 200, `X-Robots-Tag: noindex`, a visible `<h1>`, no console errors or uncaught exceptions, no failed or 4xx/5xx `/backend` requests. It also GETs the read-only `/backend` endpoints (`no-store`) and `/robots.txt`. A new page route belongs in `ROUTES` there.

Run it by hand against any deployment: `SMOKE_BASE_URL=https://<preview>.vercel.app pnpm test:smoke`.

**Deployment Protection (on for this project, so the secret is required):** previews answer 302 to `vercel.com/sso-api` without a bypass. Owner steps: Vercel project `ponghub` → Settings → Deployment Protection → Protection Bypass for Automation → enable and copy the secret → `gh secret set VERCEL_AUTOMATION_BYPASS_SECRET` (paste it when prompted). The workflow sends it as the `x-vercel-protection-bypass` header. Until the secret exists the job emits a `::warning::` ("Preview smoke skipped") and exits green without running Playwright. If the secret is set but the preview still answers 302/401/403, the spec fails with a message saying so.

### Visual regression

`pnpm test:visual` screenshots every page route on desktop and mobile in every theme in `lib/themes`. It compares them pixel for pixel with `tests/visual/__screenshots__/`. `.github/workflows/visual.yml` runs it on PRs that are ready for review and change something that can affect pixels (see Test ladder). On failure it uploads the `visual-diffs` artifact: expected, actual and diff images, plus an HTML report with a slider.

- **Deterministic by construction.** It runs against its own production server (`tests/visual/serve.mjs`) on its own port, with its own Redis prefix (`<worktree prefix>visual:`). The server reseeds that prefix on every start, with `Date` frozen and `Math.random` seeded (`freeze-time.mjs`). `global-setup.ts` adds a half-played tournament. The browser clock is frozen at the same instant, animations are off and fonts are loaded before each shot. Nothing else writes to that data, so e2e tests running in parallel can't change it.
- **Baselines are Linux-only and made in CI.** Fonts render differently per OS, so the suite skips itself on Windows and macOS (`VISUAL_ANY_OS=1` runs it anyway, to try a change; never commit those images). It's not part of `pnpm test` or `pnpm test:e2e`.
- **Updating baselines:** only when the visual change is intended. Run the **Visual regression** workflow on the PR branch (Actions → Run workflow, mode `update`), or add the `update-visual-baselines` label to the PR. It regenerates every image on Linux and commits the result to the branch. The images then show up in the PR diff.
- **The designer role approves every baseline change.** They review the changed images in the PR (or the `visual-diffs` artifact) against `client/THEME.md` before merge. **Never regenerate baselines just to make CI pass.** A diff you didn't intend is a regression: fix the code.
- New page route: add it to `routes` in `tests/design/routes.mjs` (shared by the visual suite, layout checks and design shots) and `.pa11yci.cjs`. Mask or freeze anything that changes between runs instead of loosening `maxDiffPixels`.

## Architecture Rules (enforced by ESLint)

Defined in `client/eslint.config.mjs`. Each message says what to do instead.

- **Client and shared code never imports `lib/server/`.** This covers `components/`, top-level `lib/*.ts`, `features/*/domain/` and `"use client"` files. Type-only imports are fine.
- **Pages and route handlers use services** (`getServices()`), not `storage`/`redis` directly. `admin/export` is the one deliberate exception.
- **Integration tests go through HTTP only.** No `@/lib/server` or route-module imports in `tests/integration/*.test.ts`.
- **300 lines of code per file at most.** Files that were already bigger are capped at their size when the rule arrived (`OVERSIZED` in the config). They may shrink, never grow. Split instead of raising a cap.
- **React Compiler rules are errors.** Don't call setState synchronously in an effect, read refs during render, or call impure functions during render. Derive values instead (see `lib/useIsMounted.ts` and the keyed preview state in `MatchResultForm`).
- **UI copy follows `docs/design-rubric.md`** (`ponghub/ui-copy`, in `app/` and `components/` `.tsx`). No emoji, exclamation marks, "please"/"successfully", marketing words or "Failed to …". Use the glossary terms (PongHub, Leaderboard, match, head-to-head, ELO, Sign in, league; "group" only for a tournament's groups, allowed in `components/tournament/` by the rule's `tournament` option). Rewrite the copy rather than disabling the rule.

## Agent Hooks (`.claude/settings.json`)

These run automatically in every Claude Code session on this repo:

| When | What | On failure |
|------|------|------------|
| Before every Bash/PowerShell command | `guard-main.mjs` blocks merging PRs (`gh pr merge`, merge API calls), pushing to `main`, and `gh pr create/edit` with a title that isn't a conventional commit | The command is denied with what to do instead: push the branch, open a PR, leave merging to the owner |
| After each Edit/Write in `client/`, in the background (debounced 3s) | ESLint on the files edited since the last run | Claude is woken with the problems; a clean run is silent |
| Before Claude finishes a turn that changed `client/` | Typecheck, lint of changed files, and the full Vitest suite (~15–20s) | Claude keeps working. After 3 failed attempts it stops and tells the user |
| After each Edit/Write, and at session start and stop | Impeccable's design detector (`.claude/skills/impeccable/scripts/impeccable hook`): quick checks on edited UI files, a full pass on Stop, at most 5 findings (`.impeccable/config.json`) | Claude is shown the findings; per-machine consent and overrides go in `.impeccable/config.local.json` (gitignored) |
| After each edit, **opt-in** | Full Vitest suite in the background (debounced) | Claude is woken only if tests fail |

The opt-in per-edit tests are for cost-optimized models, which benefit from continuous feedback. Frontier models do fine with the final gate alone. Enable them per machine with `"env": { "PONGHUB_HOOK_TESTS_ON_EDIT": "1" }` in `.claude/settings.local.json`. Scripts live in `.claude/hooks/`. e2e isn't part of the hooks (it needs a server); `pnpm verify` and CI run it.

**`main` is protected by the "Protect main" ruleset** (Settings → Rules): no deleting or force-pushing, and changes land through a PR. The owner (repo admin) and deploy keys can bypass it; the daily backup (`kv-backup.yml`) pushes `data_archive/` with the `BACKUP_DEPLOY_KEY` deploy key, because a personal repo can't exempt GitHub Actions. Agents work under the owner's GitHub login, which can bypass, so the guard hook (plus `permissions.deny` in `settings.json`) is still what stops agents merging or pushing to `main`. CI isn't a required check: it's path-filtered, so a docs-only PR would wait for it forever. CI being green before a merge is enforced by agents following the rules and the owner checking.

## Review Checklist

What a reviewer (human, `/code-review`, or `.github/workflows/claude-code-review.yml`) checks on every PR, beyond correctness. These are the parts of the harness lint and tests can't enforce:

1. **Behaviour changes come with a test at the right layer** (see Testing): integration for API behaviour, unit for pure logic, e2e for browser flows. A bug fix includes a test that fails without the fix. A new write route calls `requireRole()` with an action from `PERMISSIONS` before it parses, and its sweep classification (`MEMBER_WRITES`/`ADMIN_WRITES`/`ACCOUNT_WRITES`/`SITE_ADMIN_ROUTES`) matches that action's role.
2. **Nothing was weakened to get green.** No relaxed or deleted assertions, lowered coverage floors (`vitest.config.ts`), raised `OVERSIZED` caps or new rule exceptions (`eslint.config.mjs`), edited rating-oracle expectations, new `.skip`, or `eslint-disable` comments without a stated reason.
3. **`it.fails("KNOWN BUG: …")` changes only together with the fix.** When a bug is fixed, `.fails` is dropped in the same PR. A known-bug test is never deleted or flipped without one. The same goes for `KNOWN_BUGS` in `tests/design/layout.spec.ts`: an entry is added only with its issue and removed only with the fix.
4. **Integration tests stay HTTP-only.** State is created through the API or `harness/seed.ts`, not services or storage.
5. **Reuse before adding.** New UI or logic that duplicates an existing component, hook or `lib/` helper should use it instead (e.g. `PlayerSearchSelect`, `useIsMounted`, `lib/playerStats.ts`).
6. **UI and copy follow `docs/design-rubric.md`.** The lint covers banned words and terminology. A reviewer checks the rest against its designer checklist (§9): bare page headings, no decoration or duplicated nav, casing, one label per action, empty/loading/error patterns.
7. **Baseline images change only with designer approval.** A change under `tests/visual/__screenshots__/` must be an intended visual change. The designer role has reviewed it against `client/THEME.md`. It must not be a regeneration to get CI green. Raising `maxDiffPixels`, adding masks over real content or dropping routes/themes from the suite counts as weakening.
8. **Docs follow behaviour.** A change to commands, env vars, architecture rules, hooks or the season cutover updates CLAUDE.md, README or `docs/` in the same PR.

## Environment Variables

```env
# Local dev
KV_USE_LOCAL_REDIS=1
REDIS_URL=redis://localhost:6379

# Production
KV_REST_API_URL=          # Upstash REST endpoint
KV_REST_API_TOKEN=        # Upstash token
PONGHUB_SHARED_SECRET=    # Enables write auth (empty = auth disabled)
PONGHUB_AUTH_SECRET=      # Signs account sessions; required for accounts (#280). Shared-code tokens use it too, else a key derived from PONGHUB_SHARED_SECRET. Local dev/e2e default: ponghub-local-sessions
GITHUB_CLIENT_ID=         # Sign in with GitHub (#268): the OAuth app's client id. Production only, not previews (docs/github-sign-in.md)
GITHUB_CLIENT_SECRET=     # ... and its client secret. Both unset = no GitHub sign-in

# Optional
PONGHUB_AUTH_TOKEN_TTL_SECONDS=604800
PONGHUB_KEY_PREFIX=       # Local only: Redis namespace (pnpm dev sets it per worktree; ignored on Vercel)
PONGHUB_BUILD_SLOTS=3     # Local only: max concurrent production builds across all worktrees
PONGHUB_BROWSER_SLOTS=1   # Local only: how many verify runs may run their browser tests at once across worktrees
PONGHUB_KEEP_AWAKE=0      # Local only (Windows): don't hold off Modern Standby during verify, Playwright runs and agents
AZURE_SPEECH_ENDPOINT=    # Voice recording (docs/voice-recording.md): Speech resource; unset = /backend/voice answers 503
AZURE_SPEECH_KEY=
AZURE_SPEECH_MODEL=       # Optional enhanced-mode model, e.g. MAI-Transcribe-2.5 (default: standard nb-NO)
AZURE_OPENAI_ENDPOINT=    # Optional LLM fallback for sentences the rules can't read
AZURE_OPENAI_API_KEY=
AZURE_OPENAI_DEPLOYMENT=
SONIOX_API_KEY=           # Local only: pnpm voice:eval also scores Soniox (stt-async-v6) when set
PONGHUB_VOICE_CLIPS_DIR=  # Local only: keep every voice recording here as WAV + log.jsonl (e.g. voice-clips/session-1, gitignored), and turn on /match/voice/collect
PONGHUB_CHANGELOG_FILE=   # Tests only: show this JSON file on What's New instead of the git history (e2e and visual servers)
NEXT_PUBLIC_TOGGLE_ACCOUNTS=  # true: user accounts (#257). Leave unset in production until the epic ships
PONGHUB_SITE_ADMINS=      # Always site admins (create leagues, act in any league), next to the ones added in the UI (#324): "user:<account id>,github:<numeric id>". Never emails
PONGHUB_BACKUP_TOKEN=     # Bearer token for GET /backend/admin/export only (nightly backup); 32+ random characters, also a GitHub secret

# Vercel (build)
VERCEL_DEEP_CLONE=true    # Full git history in the build, so What's New isn't cut to the last 10 commits
```

**Where a Vercel value lives.** Non-secret settings for deploys (toggles, thresholds, endpoints, model names) are committed in `client/.env.vercel.production` and `client/.env.vercel.preview`, so anyone can change them with a PR. `next.config.ts` builds the file matching `VERCEL_ENV` into the app (`lib/vercelEnv.ts`). A preview reads only the preview file, and local builds read neither. Secrets (`KV_*`, `REDIS_URL`, `PONGHUB_SHARED_SECRET`, `PONGHUB_AUTH_SECRET`, API keys) stay in the Vercel project, and so does `VERCEL_DEEP_CLONE`, which Vercel reads before it clones the repo. A value set in the Vercel project wins over the file, so it's also where a temporary override goes; remove it there once the file has the right value. A name containing KEY, TOKEN, SECRET or PASSWORD, or a URL with credentials, fails the unit tests and the build. The values are inlined at build time, so a change takes effect with the next deploy.

## Redis Environments

`lib/server/storage.ts` uses `VERCEL_ENV` to namespace Redis keys, preventing preview
deployments from sharing production data:

| Environment | `VERCEL_ENV` | Key prefix | Example |
|-------------|-------------|------------|---------|
| Local dev | unset | _(none)_, or `wt-<folder>:` in a linked worktree | `tournaments` |
| Vercel preview | `preview` | `preview:` | `preview:tournaments` |
| Vercel production | `production` | _(none)_ | `tournaments` |

**Leagues (#257, #323).** Each league's keys get a second prefix after the environment's, still named for groups: `g:<id>:` (`lib/server/groups.ts`, `groupRef(id)`), e.g. `preview:g:k7f2:tournaments`. The legacy league (`LEGACY_GROUP`, id `legacy`) has an empty prefix, so its keys are exactly the ones above and backups, `data_archive/` and the rating oracle are unaffected. `getServices(group)` and `withWriteLock(write, group)` take a `GroupRef`, with no default: every route (#265) and page (#266) passes its own (see Architecture). The login attempt counters (`login-failures:<ip>`) stay global, as do accounts (`auth:*`), the league registry (`groups`) and the invite and sign-up counters (see Authentication). A new league's keys appear when it is created (`POST /backend/leagues` writes its `seasons`); nothing is written for the legacy league. The storage names (`groups`, `g:<id>:`, `auth:group-members:<id>`, memberships' `groupId`) keep "group" on purpose, so no data moves (#323).

**Seeding preview data** (run whenever you need fresh preview data):
```bash
vercel env pull --environment production --yes .env.production.local
pnpm redis:seed:preview
rm .env.production.local
```
The preview keys are pre-seeded with the sample league (17 players with Norwegian names, 145 matches, 2 seasons).
Never commit `.env.production.local` — it contains production secrets.

**Seeded accounts (#327).** Both seeds also write accounts (`example.com` addresses, password `ponghub-seed`, public, so local and preview data only), a second league (Lunsjligaen, `/league/seed-lunsj`), memberships and a stored site admin, listed in the README (Sample accounts). They are built in `scripts/seed-accounts.mjs` and written by `scripts/seed-writer.mjs` in the keys `lib/server/accounts/storage.ts` and `lib/server/groupRegistry.ts` read. `tests/integration/seedData.test.ts` signs in with them over HTTP, so a storage change that breaks them fails there. Their ids start with `seed-`: a reseed replaces those and keeps every other account, league and site admin.

## Important Patterns

- **Server-only code** lives in `lib/server/`. Never import from client components.
- **Stats are derived, not stored.** Match records are source of truth; player stats are computed on read.
- **Legacy normalization** happens in `PlayerService.loadPlayers()`: old formats are upgraded in memory on load and saved by the next write.
- **Writes go through `withWriteLock()`** (`lib/server/services/factory.ts`), not `getServices()`. Each write loads whole lists, changes them and saves them back, so concurrent writes would overwrite each other (#140). `withWriteLock` holds one Redis lock per league (`<prefix>lock:writes`, `SET NX PX`, Lua compare-and-delete to release) for the whole load-change-save. `KvStorage` refuses to save outside it, and a write that waits more than 8s answers 503. Parse and validate the request before calling it so the lock stays short.
- **Error hierarchy**: `ServerError`, `UnauthorizedError`, `NotFoundError` in `lib/server/errors.ts`.
- **Loading and error pages (#310).** `app/error.tsx` catches a page that throws ("Could not load this page" and Try again, inside the shell). Loading skeletons (`components/shell/PageSkeleton.tsx`) are `loading.tsx` files per section, never in `app/` itself: a boundary there would wrap every page, and a page that has started streaming can't answer 404 any more (an unknown league id, a tournament that doesn't exist; `navigation.spec.ts` checks the status). That's why the Leaderboard lives in the route group `app/(leaderboard)/` (the URL is still `/`), with its own `loading.tsx`. Don't add one above a page that calls `notFound()` (`tournament/`, `match/`, `league/`) or has `generateMetadata` (`players/`, `matchup/`): under a boundary its `<title>` streams into the body, and pa11y fails the page for having no title.
- **No caching, on purpose.** `getServices()` builds fresh services from Redis on every call, and API responses are `Cache-Control: no-store`. Traffic is low, so correctness beats saving Redis reads. Don't add module-level, in-memory or CDN caching back.
- **`server-only` mock**: `tests/unit/mocks/server-only.ts` stubs the `server-only` package so unit tests can import server modules without Next.js runtime guards throwing.

## Changelog (What's New)

`/whats-new`, linked by a small icon in the footer, lists the `feat` and `fix` commits on `main` since `CHANGELOG_SINCE`, grouped by month. `next.config.ts` reads `git log --first-parent` at build time and inlines the entries (`lib/changelog.ts`), so nothing generated is committed. On Vercel this needs `VERCEL_DEEP_CLONE=true`; without it the build sees 10 commits and warns.

- The PR title is the commit on `main` (squash merge), so write it for players: `feat(tournament): group matches can be played in any order`. The scope becomes the area label. `chore`, `docs`, `test`, `ci`, `refactor` and dependency bumps (`deps`, `deps-dev` scopes) never show.
- A `Changelog: <text>` line in the PR description replaces the title's text on the page; `Changelog: skip` hides a feat/fix.
- Fix an entry after merge in `lib/changelogEdits.ts`, keyed by the commit's short sha (`null` hides it).

## Data Archive

`data_archive/` contains historical season exports committed by a daily GitHub Actions workflow (`.github/workflows/kv-backup.yml`). Backup only — not source-of-truth.

**Season cutover:** follow `docs/season-cutover.md` exactly. The step order prevents data loss.

## Agent Team

PongHub is built by a team of agents (PM, designer, tester, builder, reviewer) running in parallel worktrees under herdr. Roles, model choice, the issue flow, the definition of done and the merge policy are in **`docs/agent-team.md`**. Start agents with `client/scripts/agent-worktree.sh`.

## GitHub Issues & Project Board

All work is tracked on the board at https://github.com/users/ape-dips/projects/1. Follow `docs/github-projects.md`. In short:

- Every issue is a sub-issue of its parent and goes on the board with **Work type** (Epic, Feature, Task, Bug or Chore), Priority, Size, Area and Agent set. A task is one PR, so split anything bigger.
- Before starting an issue, set Status `In progress` (`client/scripts/gh-status.sh <issue> "In progress"`). After opening the PR, set it to `In review`.
- Branch `<type>/<issue>-<slug>`. PR body starts with `Closes #N`. Use one PR per task or bug.
- PR titles are conventional commits, `type(scope): text` (types in `client/lib/conventionalCommits.ts`). The squash commit takes the title, and feat/fix titles appear on What's New (see Changelog).
- Work discovered along the way becomes a new issue under the right parent, not scope creep.

Triage happens locally in Claude Code sessions, not in GitHub Actions.

## Claude Code — Plugins & MCP Servers

### Active MCP Servers

| Server | What it provides |
|--------|-----------------|
| **Vercel MCP** (`mcp__plugin_vercel_vercel__*`) | Live access to Vercel projects, deployments, runtime logs, env var names, domains. Use to inspect production state without leaving the editor. |
| **GitHub MCP** (`mcp__plugin_github_github__*`) | PR creation/review, issue management, branch operations, commit history. |
| **Chrome DevTools MCP** (`mcp__plugin_chrome-devtools-mcp_chrome-devtools__*`) | Full browser automation — navigate pages, read DOM, execute JS, capture console errors and network requests. Use the `chrome-devtools-mcp:chrome-devtools` skill to load it. Do NOT use `mcp__claude-in-chrome__*` — the extension does not work reliably. |

### Vercel Plugin Skills

The Vercel plugin injects ecosystem knowledge automatically. Invoke explicitly when needed:

| Skill | When to use |
|-------|-------------|
| `vercel:nextjs` | App Router patterns, Server Components, Route Handlers, caching |
| `vercel:vercel-storage` | Upstash Redis / KV usage |
| `vercel:shadcn` | Component work in `components/ui/` |
| `chrome-devtools-mcp:chrome-devtools` | Visual gut-check after `pnpm dev` — browser automation via Chrome DevTools MCP |
| `vercel:verification` | Full end-to-end flow check (browser → API → Redis → response) |
| `vercel:deployments-cicd` | Deploy, promote, rollback on Vercel |
| `vercel:investigation-mode` | Systematic debugging: runtime logs → browser → deploy/env |

### Vercel Project

- **Project name:** `ponghub`. The project and team IDs are in `client/.vercel/project.json` (gitignored, written by `vercel link`); read them from there for the Vercel MCP.
- **Production domain:** `ponghub.no`
- **`client/.vercel/project.json`** must point to `ponghub` — re-run `vercel link --project ponghub` from `client/` if it gets reset.
