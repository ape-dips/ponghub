# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Next.js API Reference

**Important:** Your training data for Next.js APIs may be outdated. This project uses Next.js 16 (App Router). Before using any Next.js API, always check the local docs in `.next-docs/` first.

Key docs for this project (all under `.next-docs/01-app/`):

| Topic | Path |
|-------|------|
| Server & Client Components | `01-getting-started/05-server-and-client-components.mdx` |
| Fetching Data | `01-getting-started/07-fetching-data.mdx` |
| Caching & Revalidating | `01-getting-started/09-caching-and-revalidating.mdx` |
| Route Handlers | `01-getting-started/15-route-handlers.mdx` |
| `use client` / `use server` | `03-api-reference/01-directives/` |
| cookies, headers, redirect | `03-api-reference/04-functions/` |
| `next.config.js` options | `03-api-reference/05-config/01-next-config-js/` |
| Auth patterns | `02-guides/authentication.mdx` |
| BFF pattern | `02-guides/backend-for-frontend.mdx` |
| Forms & mutations | `02-guides/forms.mdx` |
| Caching guide | `02-guides/caching.mdx` |

## Theme System

Before adding any color, font, or design token to a component, read **`client/THEME.md`**. It covers the full token architecture, when to use each semantic class, chart theming, and how to retheme the site in one line. Never write raw `oklch()`, `#hex`, or `bg-zinc-*` values directly in components.

## Project Overview

PongHub is a table tennis match tracking app. Players record matches, and the system calculates ELO-based ratings per season. Built with Next.js 16 (App Router), backed by Vercel KV (Upstash Redis).

## Commands

All commands run from the `client/` directory using `pnpm`:

```bash
pnpm dev                    # Start dev server on :3000
pnpm redis:up               # Start local Redis via Podman (run this before pnpm dev)
pnpm redis:seed             # Seed sample data into local Redis (Office cast, local only)
pnpm redis:seed:preview     # Seed preview:* keys in production Upstash (see Redis Environments below)
pnpm test:unit              # Vitest unit tests
pnpm test:unit:watch        # Watch mode
pnpm test:e2e               # Playwright e2e tests (headless)
pnpm test:e2e:ui            # Playwright interactive UI mode
pnpm test                   # Run both unit and e2e
pnpm test:a11y              # pa11y-ci WCAG AA checks against a running app (needs PA11Y_CHROME_PATH, see THEME.md)
pnpm theme:preview          # Screenshot every theme → test-results/theme-previews/index.html
pnpm lint                   # ESLint
pnpm verify                 # lint + test + build (full CI check — run before committing)
```

To start the dev server **in the background on Windows** (e.g. when validating with Chrome DevTools):
```powershell
# Replace 3001 with any free port; use 3000 for the main project
Start-Process -FilePath "pwsh" -ArgumentList "-NonInteractive", "-Command", "Set-Location 'C:\Users\Aksel\ponghub\client'; pnpm dev -- --port 3001" -WindowStyle Hidden
# Poll until ready (~8s cold start)
Start-Sleep -Seconds 8; Invoke-WebRequest -Uri "http://localhost:3001" -TimeoutSec 10 -UseBasicParsing
```

**.env.local** is gitignored and never committed. It must exist in client/ for the app to start locally. Git worktrees do not inherit it — copy it explicitly:
```powershell
Copy-Item C:\Users\Aksel\ponghub\client\.env.local -Destination path\to\worktree\client\.env.local -Force
```

Run a single test file:
```bash
pnpm test:unit -- tests/unit/elo.test.ts
```

## Architecture

**Data flow:** Browser → `/backend/*` Route Handlers → Service Layer → KvStorage → Redis

The `/backend/*` API routes are a Backend-for-Frontend (BFF). All Redis access is server-only.

**Path alias:** `@/*` maps to `client/*` — use it for all imports within the app.

**Dev bundler:** Turbopack is the Next.js default; `next.config.ts` does not override it.

### Key Directories (`client/`)

| Path | Purpose |
|------|---------|
| `app/backend/` | API route handlers (auth, matches, players, seasons, tournaments, matchup, admin) |
| `app/` | Next.js page routes (match, players, standings, history, tournament) |
| `lib/server/` | Server-only code — services, storage, auth |
| `lib/server/services/` | Business logic: `players`, `matches`, `seasons`, `tournaments` |
| `lib/server/services/factory.ts` | Creates service instances; use this to get services, not direct instantiation |
| `lib/server/storage.ts` | KV abstraction layer (wraps Redis/Upstash) |
| `lib/server/auth.ts` | HMAC-SHA256 token generation & validation |
| `lib/elo.ts` | ELO rating calculation (pure, client-importable) |
| `lib/types.ts` | Shared domain types across client and server |
| `lib/config.ts` | App-wide constants: initial rating (400), K-factor bounds, tier thresholds |
| `lib/featureToggles.ts` | Feature flag system (reads from env/storage) |
| `lib/ratingTiers.ts` | Maps ELO ratings to named tiers (e.g. Bronze, Silver) |
| `lib/playerStats.ts` | Analytics helpers: win rates, streaks, head-to-head, insights |
| `lib/env.ts` | Typed env var parsing with defaults |
| `features/` | Domain logic: `matches/` (payload/rules), `players/` (record utils) |
| `components/ui/` | shadcn/ui component library (new-york style, neutral base) |
| `scripts/` | Standalone seed scripts (`seed-local-redis.mjs`, `seed-preview-upstash.mjs`) |
| `tests/unit/` | Vitest unit tests (~25 files, includes component and service tests) |
| `tests/e2e/` | Playwright tests (`basic-flows.spec.ts`) |

### Services

- **KvStorage** — thin Redis abstraction, no caching
- **PlayerService** — Loads/normalizes players; aggregates season stats from match history
- **MatchService** — CRUD for matches; generates sequential IDs; triggers player updates
- **SeasonsService** — Active/historical season management; per-season MMR settings
- **TournamentService** — Single-elimination bracket management; seeding, byes, round advancement

### Authentication

Custom HMAC-SHA256 token auth: user submits shared secret → POST `/backend/auth/login` → server signs token → client stores in `localStorage`, sends as `X-Ponghub-Token`. All write endpoints call `requireAuthToken()`. Reads are unauthenticated. Auth is disabled when `PONGHUB_SHARED_SECRET` is unset.

### Rating System

ELO variant in `lib/elo.ts`: initial rating 400 (configurable per season), base K-factor 64 scaled 1.0×–1.5× by score margin. **Ratings are recalculated on demand from full match history — not stored per player.**

## Environment Variables

```env
# Local dev
KV_USE_LOCAL_REDIS=1
REDIS_URL=redis://localhost:6379

# Production
KV_REST_API_URL=          # Upstash REST endpoint
KV_REST_API_TOKEN=        # Upstash token
PONGHUB_SHARED_SECRET=    # Enables write auth (empty = auth disabled)
PONGHUB_AUTH_SECRET=      # Optional token signing key (default: derived from PONGHUB_SHARED_SECRET)

# Optional
PONGHUB_AUTH_TOKEN_TTL_SECONDS=604800
```

## Redis Environments

`lib/server/storage.ts` uses `VERCEL_ENV` to namespace Redis keys, preventing preview
deployments from sharing production data:

| Environment | `VERCEL_ENV` | Key prefix | Example |
|-------------|-------------|------------|---------|
| Local dev | unset | _(none)_ | `tournaments` |
| Vercel preview | `preview` | `preview:` | `preview:tournaments` |
| Vercel production | `production` | _(none)_ | `tournaments` |

**Seeding preview data** (run whenever you need fresh preview data):
```bash
vercel env pull --environment production --yes .env.production.local
pnpm redis:seed:preview
rm .env.production.local
```
The preview keys are pre-seeded with the Office cast (17 players, 145 matches, 2 seasons).
Never commit `.env.production.local` — it contains production secrets.

## Important Patterns

- **Server-only code** lives in `lib/server/`. Never import from client components.
- **Stats are derived, not stored.** Match records are source of truth; player stats are computed on read.
- **Legacy normalization** happens in `PlayerService.loadPlayers()` — old formats are upgraded on load.
- **Error hierarchy**: `ServerError`, `UnauthorizedError`, `NotFoundError` in `lib/server/errors.ts`.
- **No caching, on purpose.** `getServices()` builds fresh services from Redis on every call, and API responses are `Cache-Control: no-store`. Traffic is low, so correctness beats saving Redis reads. Don't add module-level, in-memory or CDN caching back.
- **`server-only` mock**: `tests/unit/mocks/server-only.ts` stubs the `server-only` package so unit tests can import server modules without Next.js runtime guards throwing.

## Data Archive

`data_archive/` contains historical season exports committed by a daily GitHub Actions workflow (`.github/workflows/kv-backup.yml`). Backup only — not source-of-truth.

**Season cutover:** follow `docs/season-cutover.md` exactly. The step order prevents data loss.

## GitHub Issues

When creating issues (via `gh` CLI or GitHub MCP), always add appropriate labels before finishing. Available labels: `bug`, `enhancement`, `documentation`, `good first issue`, `help wanted`, `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`.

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

- **Project name:** `ponghub` (`prj_h5G9osrBsu5icyN618xA35a9riwM`)
- **Team:** `aksel-pettersens-projects` (`team_cPPXsXQgZqpsKaRCiXIjm6uG`)
- **Production domain:** `ponghub.no`
- **Upstash instance:** `mutual-dove-40327.upstash.io`
- **`client/.vercel/project.json`** must point to `ponghub` — re-run `vercel link --project ponghub` from `client/` if it gets reset.
