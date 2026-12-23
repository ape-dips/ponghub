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
pnpm redis:up               # Start local Redis and Postgres via Podman or Docker (run this before pnpm dev)
pnpm db:migrate             # Create this worktree's Postgres database and Better Auth's tables (pnpm dev and the e2e servers do it themselves; on Vercel the build does it, see docs/accounts.md)
pnpm redis:seed             # Seed sample data into this worktree's Redis prefix and Postgres database (main checkout: no prefix; prints both) (a sample league with Norwegian names, plus accounts and a second league, password ponghub-seed, see README; local only; -- --dataset stress|empty for awkward or no data)
pnpm redis:seed:preview     # Seed preview:* keys in production Upstash (see Redis Environments below)
pnpm league:move-legacy -- --target <local|preview|production> [--apply]   # Move the legacy league to a normal league (#413, once at #334's rollout; dry run without --apply; runbook: docs/move-legacy-league.md)
pnpm test:unit              # Vitest: unit + integration projects
pnpm test:unit:watch        # Watch mode
pnpm test:e2e               # Playwright e2e against a production build of the current code, rebuilt only when app code changed (PLAYWRIGHT_DEV=1: dev server)
pnpm test:e2e:ui            # Playwright interactive UI mode
pnpm test:e2e:accounts      # e2e of the account UI (tests/e2e/accounts/) against a build with the accounts toggle on
SMOKE_BASE_URL=https://… pnpm test:smoke   # Read-only smoke test of a deployed app (see docs/testing.md)
pnpm test                   # Run both unit and e2e
pnpm test:a11y              # pa11y-ci WCAG AA checks against a running app (needs PA11Y_CHROME_PATH, see THEME.md)
pnpm theme:preview          # Screenshot every theme → test-results/theme-previews/index.html
pnpm test:visual            # Visual regression vs the committed Linux baselines (skips on Windows/macOS, see docs/testing.md)
pnpm test:layout            # Layout checks: every route × 5 viewports × 3 datasets, nothing off-screen/clipped/overlapping (any OS)
pnpm design:shots           # Screenshots + layout measurements with the stress and empty datasets → client/design-shots/ (optional; reviews use Impeccable)
pnpm voice:eval             # Score Azure speech set-ups on recorded clips in client/voice-clips/ (see docs/voice-recording.md)
pnpm voice:review           # Listen to the clips voice:eval got wrong and fix, keep or delete them (local page)
pnpm build:prod             # The production build e2e and visual share, if its inputs changed (scripts/prod-build.mjs)
pnpm lint                   # ESLint, zero warnings allowed (includes the architecture and copy rules below)
pnpm verify                 # Before pushing: lint, typecheck, unit (coverage), then build, e2e (also with the accounts toggle on), and layout checks for the pages the change affects (--full: all)
```

### Parallel worktrees

Every git worktree gets its own dev port, Redis namespace and Postgres database (`scripts/worktree-env.mjs`), so several agents can run `pnpm dev` and `pnpm test:e2e` at once:

| Checkout | Port | Redis key prefix | Postgres database |
|----------|------|------------------|-------------------|
| Main checkout | 3000 | _(none)_ | `ponghub` |
| Linked worktree | 3100–3899, hashed from its path (printed on start) | `wt-<folder>:` | `ponghub_wt_<folder>` |

`PORT` (or `pnpm dev -- --port N`), `PONGHUB_KEY_PREFIX` and `DATABASE_URL` override them. e2e serves a production build on the dev port + 1000, visual regression on + 2000 and the accounts e2e on + 4000; layout checks and design shots start their own servers. Builds are shared and reused while their inputs are unchanged. Heavy tools are capped and run at below-normal priority, and machine-wide slots (`PONGHUB_BUILD_SLOTS`, `PONGHUB_BROWSER_SLOTS`) make worktrees take turns: one local Playwright run at a time. A fresh worktree needs `pnpm install`, a copy of `.env.local`, and Redis and Postgres running (`pnpm redis:up`, shared by all worktrees). Ports, prefixes, the shared builds, load limits, keep-awake and leftover processes: **`docs/parallel-worktrees.md`**.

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

**Leagues (#265, #266, #323).** Every league route and page exists twice, from one implementation. `/backend/...` and the old page URLs are the legacy league, exactly as before, toggle on or off. `/backend/league/[league]/...` and `/league/[league]/...` take the league's id (`legacy` is the legacy league) and answer 404 while the `accounts` toggle is off or the id is unknown. A route handler lives in `lib/server/routes/<area>.ts` and gets a `GroupScope` (`legacyScope`, `leagueScope`); a route file is one line. A page reads its league with `pageLeague(params)`; browser code builds links and fetches with `useLeagueHref()` and `useLeagueApi()`. A new league route or page gets its twin and takes its league from the scope, never a default. With the toggle on, `/` is the combined Leaderboard of every league (#333) and `/league/legacy` the legacy league's. Once the legacy league has moved (#413's script, `groups:legacy-move` finished) and only with the toggle on, its pages redirect (308) to the new league in `client/proxy.ts`, its routes answer 410 and the registry hides it (#414, `lib/server/legacyMove.ts`). Users and URLs say league; the server and storage still say group (`GroupRef`, `groups`, `g:<id>:`), on purpose. Details: **`docs/accounts.md`**.

**Path alias:** `@/*` maps to `client/*` — use it for all imports within the app.

**Dev bundler:** Turbopack is the Next.js default; `next.config.ts` does not override it.

### Key Directories (`client/`)

| Path | Purpose |
|------|---------|
| `app/backend/` | API route handlers (auth, matches, players, seasons, tournaments, matchup, admin); the league routes again per league under `app/backend/league/[league]/`; leagues themselves (create, join, invite, members) under `app/backend/leagues/` |
| `app/league/[league]/` | The league pages per league id (#266, #323): one-line re-exports of the legacy pages, plus a layout that 404s unknown ids and the toggle off |
| `components/settings/` | The settings pages (#325): `SettingsFrame`, the sections' building blocks (`parts.tsx`) and the sections under `/settings`; a league's settings (#326) reuse the frame from `league/` |
| `components/league/` | `useLeagueId`, `useLeagueHref`, `useLeagueApi`, `useLeaguePath`: the current league, from the URL; `useNavLeague`: where the nav goes on `/` and your settings, which have no league (#339); `LeagueSwitcher` in the header (#267) |
| `lib/server/routes/` | The league route handlers, shared by `/backend/...` and `/backend/league/[league]/...` (`scope.ts`, `leagueScope.ts`: how a route gets its league) |
| `app/` | Next.js page routes (match, players, standings, history, tournament) |
| `lib/server/` | Server-only code — services, storage, auth |
| `lib/server/services/` | Business logic: `players`, `matches`, `seasons`, `tournaments` |
| `lib/server/services/factory.ts` | Creates service instances; use this to get services, not direct instantiation |
| `lib/server/storage.ts` | KV abstraction layer (wraps Redis/Upstash) |
| `lib/server/auth.ts` | HMAC-SHA256 token generation & validation |
| `lib/server/accounts/` | User accounts (#257) on Better Auth: its instance, session, users and social sign-in (`betterAuth*.ts`, `socialProviders.ts`; linking onto an unverified account in `betterAuthLinking.ts`), account emails (`mail.ts`), invite code limits, site admins, your own account and `permissions.ts` (`requireRole`). File by file: `docs/accounts.md` |
| `lib/elo.ts` | ELO rating calculation (pure, client-importable) |
| `lib/types.ts` | Shared domain types across client and server |
| `lib/config.ts` | App-wide constants: initial rating (400), K-factor bounds, tier thresholds |
| `lib/featureToggles.ts` | Feature flag system (reads from env/storage) |
| `lib/ratingTiers.ts` | Maps ELO ratings to named tiers (e.g. Bronze, Silver) |
| `lib/playerStats.ts` | Analytics helpers: win rates, streaks, head-to-head, insights |
| `lib/tournament*.ts` | Tournament rules: groups and standings, knockout bracket, series (pure, client-importable) |
| `components/voice/`, `lib/voice/`, `lib/server/voice/` | Recording a match by voice on the wall tablet (`/match/voice`, full screen like the TV display): the recorder, the sentence rules and the Azure calls. See `docs/voice-recording.md` |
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

**User accounts (#257, behind the `accounts` toggle, off in production).** With `NEXT_PUBLIC_TOGGLE_ACCOUNTS=true` people sign up with email and password or sign in with Google, Microsoft or GitHub through Better Auth (#364), join leagues with invite codes and get a role in each (`member` or `admin`); site admins act anywhere. Better Auth keeps users, sessions and sign-in methods in Postgres (Neon on Vercel); Redis keeps each user's memberships and player links. A social sign-in joins an existing account by email only when the provider verified the email, and Microsoft never does. With the toggle off every account route answers 404, nothing loads Better Auth and none of the account UI renders or fetches. The rules a change touches most:
- **Roles on writes (#263):** `requireRole()` checks in this order: authenticate (401), resolve the league (404), authorize in that league (403), then the route parses and takes `withWriteLock`. `PERMISSIONS` (`lib/permissions.ts`, shared with the browser's write gate) maps each action to the least role it needs. A cookie on an unsafe method must also pass `requireSameOrigin` (403). Without `PONGHUB_AUTH_SECRET` writes take the shared-code token exactly as with the toggle off.
- **Session:** `currentUser()` reads only Better Auth's session (`auth.api.getSession` with the request's headers, only when its cookie is there). Sign-up, sign-in and sign-out are Better Auth's routes under `/backend/auth/`; `GET /backend/auth/session` adds the leagues and roles. Better Auth's user id keys the user's Redis record. Disconnecting a sign-in method and deleting an account without a password need a session signed in within the last day. Route handlers read `Cookie` and write `Set-Cookie` themselves (not `next/headers`), so they run the same in integration tests.
- **Storage:** accounts are global (`auth:*`, saved under `auth:lock:writes`). Nothing scans for users.
- **Accounts and players (#332):** a membership's `playerId` is the league player the account plays as. A player whose account left is `hidden: true`: still in history, matches, ratings and tournaments, left out of the Leaderboard, the Players page and the pickers (`listedPlayers`).
- **Browser:** every write calls `useAuthGate().ensureAllowed(action)` first and sends `authHeaders`. Nothing account-related goes in `localStorage`.

**`docs/accounts.md`** has the rest: every account and league route with its checks and errors, memberships, accounts and players, managing a league, site admins, your own account, attempt limits, the sign-in methods (email, Google, Microsoft, GitHub; linking), storage, the UI and the write gate. Setting up the OAuth apps: `docs/social-sign-in.md`.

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

- **e2e tests own their data.** Import `test`/`expect` from `tests/e2e/support/fixtures.ts`, not `@playwright/test`, and use its fixtures (`players`, `record()`, `loggedIn()`, the `rivalry` league); never rely on seeded names or another test's writes. Only `support/seasons.ts` and `support/leagues.ts` know storage keys. A spec that changes global state is `*.serial.spec.ts`. e2e has no retries; a flaky test is a bug to fix, not to retry.
- **UI behind the `accounts` toggle** is tested in `tests/e2e/accounts/` (`pnpm test:e2e:accounts`). The main e2e config stays toggle-off.
- **Integration tests go through HTTP only**, via `tests/integration/harness/`. Don't import services or storage in them. Only `harness/fakeRedis.ts` and `harness/seed.ts` know the storage format.
- **The auth sweep** (`tests/integration/auth.test.ts`) finds routes from the file system. A new public write goes in `PUBLIC_WRITES` deliberately; every other write must be in exactly one of `MEMBER_WRITES`, `ADMIN_WRITES`, `ACCOUNT_WRITES` or `SITE_ADMIN_ROUTES`.
- **Rating oracle** (`tests/unit/ratingOracle.test.ts`) must reproduce the ratings production stored. Don't edit the expectations.
- **Accessibility** (`tests/e2e/a11y.spec.ts`): a new route or interactive widget gets an entry there. Known a11y bugs are `test.fail("KNOWN BUG: #<issue> ...")`.
- **Layout checks** (`pnpm test:layout`): a known violation is an entry in `KNOWN_BUGS` in `layout.spec.ts`, removed in the PR that fixes it. A new page route goes in `tests/design/routes.mjs` (shared with the visual suite), `.pa11yci.cjs` and the smoke test's `ROUTES`.
- **Known bugs** are `it.fails("KNOWN BUG: ...")`. They pass while the bug exists and go red once it's fixed. When you fix one, drop `.fails` so the test guards the fix.
- **Test first** for new behaviour and bug fixes: write the failing test at the right layer, watch it fail for the right reason, then implement.
- Assert exact values and resulting state, not "was called" or "is truthy".
- Build test data with `tests/fixtures/builders.ts` so schema changes touch one file.
- **No fixed passwords in tests** (#398): make them at run time with `testPassword()` from `tests/fixtures/passwords.ts`. A deliberately invalid one (too short, too long) can stay a literal. CodeQL skips `client/tests/` and the test-only fakes (`.github/codeql/codeql-config.yml`).

**The full rules per layer, the test ladder, the preview smoke test and visual regression are in `docs/testing.md`.** In short: cheap checks run on every edit and turn, `pnpm verify` before every push, CI on every PR push, and e2e and visual only on PRs marked ready, so open a PR as a draft while it's still changing. The preview smoke test is read-only; keep it that way. Visual baselines are Linux-only and made in CI; the designer role approves every baseline change, and baselines are never regenerated just to make CI pass.


## Architecture Rules (enforced by ESLint)

Defined in `client/eslint.config.mjs`. Each message says what to do instead.

- **Client and shared code never imports `lib/server/`.** This covers `components/`, top-level `lib/*.ts`, `features/*/domain/` and `"use client"` files. Type-only imports are fine.
- **Pages and route handlers use services** (`getServices()`), not `storage`/`redis` directly. `admin/export` is the one deliberate exception.
- **Integration tests go through HTTP only.** No `@/lib/server` or route-module imports in `tests/integration/*.test.ts`.
- **300 lines of code per file at most.** Files that were already bigger are capped at their size when the rule arrived (`OVERSIZED` in the config). They may shrink, never grow. Split instead of raising a cap.
- **React Compiler rules are errors.** Don't call setState synchronously in an effect, read refs during render, or call impure functions during render. Derive values instead (see `lib/useIsMounted.ts` and the keyed preview state in `MatchResultForm`).
- **UI copy follows `docs/design-rubric.md`** (`ponghub/ui-copy`, in `app/` and `components/` `.tsx`). No emoji, exclamation marks, "please"/"successfully", marketing words or "Failed to …". Use the glossary terms (PongHub, Leaderboard, match, head-to-head, ELO, Sign in, league; "group" only for a tournament's groups, allowed in `components/tournament/` by the rule's `tournament` option). Rewrite the copy rather than disabling the rule.

## Agent Hooks (`.claude/settings.json`)

These run in every Claude Code session on this repo. Before every shell command, `guard-main.mjs` blocks merging PRs (except in the main checkout when the owner set `PONGHUB_ALLOW_MERGE=1` there, for the orchestrator), pushing to `main`, and `gh pr create/edit` with a title that isn't a conventional commit. After edits in `client/`, ESLint runs in the background and wakes Claude only on problems. Before a turn that changed `client/` ends, typecheck, lint of changed files and the full Vitest suite run; Claude keeps working until they pass, and stops after 3 failed attempts. Impeccable's design detector checks edited UI files. Full Vitest after each edit is opt-in (`PONGHUB_HOOK_TESTS_ON_EDIT=1` in `.claude/settings.local.json`). `main` has the "Protect main" ruleset, but agents use the owner's login, which can bypass it, so the guard hook is what stops agents merging or pushing to `main`. What each hook does and how `main` is protected: **`docs/agent-hooks.md`**.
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
DATABASE_URL=             # Postgres for accounts (#351, Better Auth's tables). Neon on Vercel: previews share one database, production gets its own at rollout and has none until then (#350). Local: pnpm dev and the e2e servers set it per worktree (scripts/worktree-env.mjs)
DATABASE_URL_UNPOOLED=    # Neon's direct connection (its Vercel integration sets it). The Vercel build migrates Better Auth's tables over it, else over DATABASE_URL (#372)
BETTER_AUTH_SECRET=       # Better Auth's signing key (OAuth state, cookies), 32+ random characters, a different value for production and preview. Local dev/e2e default in scripts/worktree-env.mjs
BETTER_AUTH_URL=          # The app's base URL for Better Auth (links in emails). Production: https://ponghub.no in client/.env.vercel.production. Previews ignore it and use their own URLs (#373). Local dev/e2e: set to the server's own URL
PONGHUB_AUTH_SECRET=      # Required for accounts (#280): without it the account routes answer 503. Signs shared-code tokens (else a key derived from PONGHUB_SHARED_SECRET). Local dev/e2e default: ponghub-local-sessions
GITHUB_CLIENT_ID=         # Sign in with GitHub (#359, Better Auth): the OAuth app's client id; callback /backend/auth/callback/github. Production only, not previews (docs/social-sign-in.md)
GITHUB_CLIENT_SECRET=     # ... and its client secret. Both unset = no GitHub sign-in
GOOGLE_CLIENT_ID=         # Sign in with Google (#360, Better Auth): the OAuth client's id; callback /backend/auth/callback/google. Production only, not previews (docs/social-sign-in.md)
GOOGLE_CLIENT_SECRET=     # ... and its client secret. Both unset = no Google sign-in
MICROSOFT_CLIENT_ID=      # Sign in with Microsoft (#360, tenant "common": personal and work accounts): the app registration's id; callback /backend/auth/callback/microsoft. Production only, not previews (docs/social-sign-in.md)
MICROSOFT_CLIENT_SECRET=  # ... and its client secret's value. Both unset = no Microsoft sign-in. Microsoft emails never link to an existing account (#364)
RESEND_API_KEY=           # Account emails (#352) through Resend, from noreply@ponghub.no. Secret. Unset = the email is printed to the terminal (production refuses)

# Optional
PONGHUB_AUTH_TOKEN_TTL_SECONDS=604800   # How long a shared-code token lasts
PONGHUB_KEY_PREFIX=       # Local only: Redis namespace (pnpm dev sets it per worktree; ignored on Vercel)
PONGHUB_BUILD_SLOTS=3     # Local only: max concurrent production builds across all worktrees
PONGHUB_BROWSER_SLOTS=1   # Local only: how many Playwright runs (e2e, layout, design shots, verify's browser steps) may run at once across worktrees
PONGHUB_LOCAL_WORKERS=2   # Local only: Playwright workers for e2e, accounts e2e, layout checks and design shots (CI keeps its own)
PONGHUB_VITEST_WORKERS=6  # Local only: Vitest worker threads (unit + integration, the Stop hook too); uncapped it took one per core, 8.8 GB (#407). CI keeps Vitest's default count, and runs forks with --no-wasm-code-gc against a Node 24 V8 crash (#457)
PONGHUB_PRIORITY=normal   # Local only: don't lower builds, test runs and agents to below-normal priority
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
PONGHUB_FAKE_PWNED_PASSWORDS=  # Tests only: 1 makes the accounts e2e server answer Have I Been Pwned itself, with `password1234` as the only leaked password (set by scripts/e2e-server.mjs)
PONGHUB_MAIL_OUTBOX=      # Tests only: without RESEND_API_KEY, also add each account email's {to, subject, url} to this file as a JSON line (the accounts e2e server sets it, tests/e2e/accounts/email.ts reads it)
NEXT_PUBLIC_TOGGLE_ACCOUNTS=  # true: user accounts (#257). Leave unset in production until the epic ships
NEXT_PUBLIC_TOGGLE_GROUPED_LEADERBOARD=  # true: / with accounts on groups All leagues by league, each with its own ranks (#426), only your leagues once you're in one, and one league as its full Leaderboard (#476). On in previews (.env.vercel.preview) and the accounts e2e build, unset in production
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

**Leagues (#257, #323).** Each league's keys get a second prefix after the environment's, `g:<id>:` (`groupRef(id)` in `lib/server/groups.ts`), e.g. `preview:g:k7f2:tournaments`. The legacy league (`LEGACY_GROUP`) has an empty prefix, so backups, `data_archive/` and the rating oracle are unaffected. `getServices(group)` and `withWriteLock(write, group)` take a `GroupRef` with no default. Accounts (`auth:*`), the league registry (`groups`) and the attempt counters stay global. The keys a league owns are listed once, in `lib/server/groupKeys.mjs` (`GROUP_DATA_KEYS`): a new one goes there, or deleting a league and the legacy league move leave it behind (`tests/unit/groupKeys.test.ts`). More: `docs/accounts.md`, League keys in Redis.

**Seeding preview data** (run whenever you need fresh preview data):
```bash
vercel env pull --environment production --yes .env.production.local
pnpm redis:seed:preview
rm .env.production.local
```
Previews share production's Upstash (their keys get `preview:`), so the Redis credentials come from the production pull. Only the Redis keys are seeded: previews' Better Auth tables are in the Neon database connected to Preview, which this seed never touches. (`vercel env pull --environment preview` leaves Neon's connection variables empty because they're sensitive; for a direct connection copy the string from Neon's Connect dialog by hand.)
The preview keys are pre-seeded with the sample league (17 players with Norwegian names, 145 matches, 2 seasons) and no accounts (#398): previews are public, so the owner signs up their own there. The seed takes away the accounts, second league and stored site admins an earlier preview seed wrote (ids starting with `seed-`) and keeps the accounts people made.
Never commit `.env.production.local` — it contains secrets.

**Seeded accounts (#327).** The local seed also writes accounts and a second league (password `ponghub-seed`, public, so local data only), listed in the README (Sample accounts). The sign-ins are Better Auth users, created through its server API in the worktree's Postgres; memberships stay in Redis. How they're written and checked: `docs/accounts.md`, Seeded accounts.

## Important Patterns

- **Server-only code** lives in `lib/server/`. Never import from client components.
- **Stats are derived, not stored.** Match records are source of truth; player stats are computed on read.
- **Legacy normalization** happens in `PlayerService.loadPlayers()`: old formats are upgraded in memory on load and saved by the next write.
- **Writes go through `withWriteLock()`** (`lib/server/services/factory.ts`), not `getServices()`. Each write loads whole lists, changes them and saves them back, so concurrent writes would overwrite each other (#140). `withWriteLock` holds one Redis lock per league (`<prefix>lock:writes`, `SET NX PX`, Lua compare-and-delete to release) for the whole load-change-save. `KvStorage` refuses to save outside it, and a write that waits more than 8s answers 503. Parse and validate the request before calling it so the lock stays short.
- **Error hierarchy**: `ServerError`, `UnauthorizedError`, `NotFoundError` in `lib/server/errors.ts`.
- **Loading and error pages (#310).** `app/error.tsx` catches a page that throws ("Could not load this page" and Try again, inside the shell). Loading skeletons (`components/shell/PageSkeleton.tsx`) are `loading.tsx` files per section, never in `app/` itself: a boundary there would wrap every page, and a page that has started streaming can't answer 404 any more (an unknown league id, a tournament that doesn't exist; `navigation.spec.ts` checks the status). That's why the Leaderboard lives in the route group `app/(leaderboard)/` (the URL is still `/`), with its own `loading.tsx`. Don't add one above a page that calls `notFound()` (`tournament/`, `match/`, `league/`) or has `generateMetadata` (`players/`, `matchup/`): under a boundary its `<title>` streams into the body, and pa11y fails the page for having no title.
- **Providers around every page keep a fixed context value (#386).** A context value that changes while a streamed page is still waiting for React's reveal makes React drop the streamed HTML and render the page on the client, leaving a hidden copy (`<div hidden id="S:0">`) in the DOM. So `AuthProvider` and `AccountProvider` keep what they load (token, session, dialog state) in a store from `lib/store.ts`, read with `useSyncExternalStore`, and their context value holds only that store and stable callbacks. A new provider in `AppShell` does the same. `tests/unit/authHydration.test.tsx` checks it.
- **Time text renders the same on the server and in the browser (#431).** Hours, weekdays and "yesterday" are read in the league's time zone (`LEAGUE_TIME_ZONE` in `lib/config.ts`, Europe/Oslo, no per-league setting) with `localDayAndHour`/`localDayNumber` from `lib/dates.ts`, never `getHours()`/`getDay()`. `formatDate`/`formatTime`/`formatDateTime` default to that zone too (#452). Text relative to "now" takes the server's time as a prop (`ActivityFeed`'s `now`, `PlayerInsights`' `now` for the last-7-days form, `computePlayerInsights(…, now, …)`), never `Date.now()` during render.
- **No caching, on purpose.** `getServices()` builds fresh services from Redis on every call, and API responses are `Cache-Control: no-store`. Traffic is low, so correctness beats saving Redis reads. Don't add module-level, in-memory or CDN caching back.
- **Security headers (#362)** are in `lib/securityHeaders.ts`. `client/proxy.ts` gives every page a CSP with a fresh nonce per request (the Next.js 16 CSP guide's way; Next.js adds the nonce to its own scripts), and `next.config.ts` gives API routes `default-src 'none'` and every response `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy` (microphone on our own origin, for `/match/voice`). Scripts run only with the nonce or when a nonced script loads them (`'strict-dynamic'`), so a new third-party script is loaded from code, not an inline `<script>`. Inline styles are allowed. `tests/e2e/security-headers.spec.ts` checks the headers and that key pages log no CSP violations.
- **`server-only` mock**: `tests/unit/mocks/server-only.ts` stubs the `server-only` package so unit tests can import server modules without Next.js runtime guards throwing.

## Changelog (What's New)

`/whats-new`, linked by a small icon in the footer, lists the `feat` and `fix` commits on `main` since `CHANGELOG_SINCE`, grouped by month. `next.config.ts` reads `git log --first-parent` at build time and inlines the entries (`lib/changelog.ts`), so nothing generated is committed. On Vercel this needs `VERCEL_DEEP_CLONE=true`; without it the build sees 10 commits and warns.

- The PR title is the commit on `main` (squash merge), so write it for players: `feat(tournament): group matches can be played in any order`. The scope becomes the area label (`ui` reads "UI", `a11y` "Accessibility"). `chore`, `docs`, `test`, `ci`, `refactor`, dependency bumps (`deps`, `deps-dev` scopes) and the agents' tooling (`harness` scope) never show.
- A `Changelog: <text>` line in the PR description replaces the title's text on the page (wrapped onto the next lines is fine, up to a blank line); `Changelog: skip` hides a feat/fix.
- Fix an entry after merge in `lib/changelogEdits.ts`, keyed by the commit's short sha (`null` hides it).

## Data Archive

`data_archive/` contains historical season exports committed by a daily GitHub Actions workflow (`.github/workflows/kv-backup.yml`). Backup only — not source-of-truth.

**Season cutover:** follow `docs/season-cutover.md` exactly. The step order prevents data loss.

## Agent Team

PongHub is built by a team of agents (PM, designer, tester, builder, reviewer) running in parallel worktrees under herdr. Roles, model choice, the issue flow, the definition of done and the merge policy are in **`docs/agent-team.md`**. Start agents with `client/scripts/agent-worktree.sh`. Builders stop once their PR is ready; the orchestrator watches CI and when the agents are done (`client/scripts/watch-agents.sh`).

## GitHub Issues & Project Board

All work is tracked on the board at https://github.com/users/ape-dips/projects/1. Follow `docs/github-projects.md`. In short:

- Every issue is a sub-issue of its parent and goes on the board with **Work type** (Epic, Feature, Task, Bug or Chore), Priority, Size, Area and Agent set. A task is one PR of at most size M, so split anything bigger.
- Before starting an issue, set Status `In progress` (`client/scripts/gh-status.sh <issue> "In progress"`). After opening the PR, set it to `In review`.
- Branch `<type>/<issue>-<slug>`. PR body starts with `Closes #N`. Use one PR per task or bug.
- PR titles are conventional commits, `type(scope): text` (types in `client/lib/conventionalCommits.ts`). The squash commit takes the title, and feat/fix titles appear on What's New (see Changelog).
- Work discovered along the way becomes a new issue under the right parent, not scope creep.

Triage happens locally in Claude Code sessions, not in GitHub Actions.

## Claude Code — Plugins & MCP Servers

The Vercel, GitHub and Chrome DevTools MCP servers are active, and the Vercel plugin adds skills such as `vercel:nextjs`, `vercel:verification` and `vercel:investigation-mode`. For browser checks load the `chrome-devtools-mcp:chrome-devtools` skill. Do NOT use `mcp__claude-in-chrome__*` — the extension does not work reliably. What each server and skill is for: **`docs/claude-code-tools.md`**.

### Vercel Project

- **Project name:** `ponghub`. The project and team IDs are in `client/.vercel/project.json` (gitignored, written by `vercel link`); read them from there for the Vercel MCP.
- **Production domain:** `ponghub.no`
- **`client/.vercel/project.json`** must point to `ponghub` — re-run `vercel link --project ponghub` from `client/` if it gets reset.
