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

## Project Overview

PongHub is a table tennis match tracking app. Players record matches, and the system calculates ELO-based ratings per season. Built with Next.js 16 (App Router), backed by Vercel KV (Upstash Redis).

## Commands

All commands run from the `client/` directory using `pnpm`:

```bash
pnpm dev                # Start dev server on :3000
pnpm redis:up           # Start local Redis via Docker (required for dev)
pnpm redis:seed         # Seed sample data into local Redis
pnpm test:unit          # Vitest unit tests
pnpm test:unit:watch    # Watch mode
pnpm test:e2e           # Playwright e2e tests
pnpm lint               # ESLint
pnpm verify             # lint + test + build (full CI check — run before committing)
```

Run a single test file:
```bash
pnpm test:unit -- tests/unit/elo.test.ts
```

## Architecture

**Data flow:** Browser → `/backend/*` Route Handlers → Service Layer → KvStorage → Redis

The `/backend/*` API routes are a Backend-for-Frontend (BFF). All Redis access is server-only.

### Key Directories (`client/`)

| Path | Purpose |
|------|---------|
| `app/backend/` | API route handlers (auth, CRUD endpoints) |
| `app/` | Next.js page routes (match, players, standings, history, tournament) |
| `lib/server/` | Server-only code — services, storage, auth |
| `lib/server/services/` | Business logic: `players`, `matches`, `seasons`, `tournaments` |
| `lib/server/storage.ts` | KV abstraction layer (wraps Redis/Upstash) |
| `lib/server/auth.ts` | HMAC-SHA256 token generation & validation |
| `lib/elo.ts` | ELO rating calculation (pure, client-importable) |
| `lib/types.ts` | Shared domain types across client and server |
| `features/` | Domain logic: `matches/` (payload/rules), `players/` (record utils) |
| `components/ui/` | shadcn/ui component library |

### Services

- **KvStorage** — Redis abstraction; optional in-memory cache (10-min TTL, off by default via `PONGHUB_ENABLE_MEMORY_CACHE`)
- **PlayerService** — Loads/normalizes players; aggregates season stats from match history
- **MatchService** — CRUD for matches; generates sequential IDs; triggers player updates
- **SeasonsService** — Active/historical season management; per-season MMR settings
- **TournamentService** — Single-elimination bracket management; seeding, byes, round advancement
- **MatchController** — Coordinates match recording, head-to-head stats, and preview data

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
PONGHUB_AUTH_SECRET=      # Token signing key

# Optional
PONGHUB_AUTH_TOKEN_TTL_SECONDS=604800
PONGHUB_ENABLE_MEMORY_CACHE=1
```

## Important Patterns

- **Server-only code** lives in `lib/server/`. Never import from client components.
- **Stats are derived, not stored.** Match records are source of truth; player stats are computed on read.
- **Legacy normalization** happens in `PlayerService.loadPlayers()` — old formats are upgraded on load.
- **Error hierarchy**: `ServerError`, `UnauthorizedError`, `NotFoundError` in `lib/server/errors.ts`.
- **Data freshness**: Use `cache: "no-store"` in server components for leaderboard/player data.

## Data Archive

`data_archive/` contains historical season exports committed by a daily GitHub Actions workflow (`.github/workflows/kv-backup.yml`). Backup only — not source-of-truth.
