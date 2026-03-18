# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

PongHub is a table tennis match tracking app. Players record matches, and the system calculates ELO-based ratings per season. The app is built with Next.js 16 (App Router), backed by Vercel KV (Upstash Redis).

## Commands

All commands are run from the `client/` directory using `pnpm`.

```bash
# Development
pnpm dev               # Start dev server on :3000
pnpm redis:up          # Start local Redis via Docker (required for dev)
pnpm redis:seed        # Seed sample data into local Redis

# Testing
pnpm test:unit         # Run unit tests (Vitest)
pnpm test:unit:watch   # Watch mode
pnpm test:e2e          # Run Playwright e2e tests
pnpm test              # Run all tests

# Quality
pnpm lint              # ESLint
pnpm verify            # lint + test + build (full CI check)
pnpm build             # Production build
```

### Running a single test

```bash
pnpm test:unit -- --reporter=verbose <test-file-pattern>
# e.g.: pnpm test:unit -- tests/unit/elo.test.ts
```

## Architecture

### Data Flow

```
Browser → Next.js Route Handlers (/backend/*) → Service Layer → KvStorage → Redis
```

The `/backend/*` API routes act as a **Backend-for-Frontend (BFF)**. All Redis access is server-only — the client never talks to Redis directly.

### Key Directories (`client/`)

| Path | Purpose |
|------|---------|
| `app/backend/` | API route handlers (authentication, CRUD endpoints) |
| `app/(pages)/` | Next.js page routes using React Server Components |
| `lib/server/` | Server-only code (`"use server"`) — services, storage, auth |
| `lib/server/services/` | Business logic: `players.ts`, `matches.ts`, `seasons.ts` |
| `lib/server/storage.ts` | KV abstraction layer (wraps Redis/Upstash) |
| `lib/server/auth.ts` | HMAC-SHA256 token generation & validation |
| `lib/elo.ts` | ELO rating calculation (pure, client-importable) |
| `lib/types.ts` | Shared domain types used across client and server |
| `components/ui/` | shadcn/ui component library |
| `features/` | Domain-driven feature logic (matches, players) |
| `tests/unit/` | Vitest unit tests |
| `tests/e2e/` | Playwright end-to-end tests |

### Services

- **KvStorage** — Redis abstraction; optional in-memory cache (10-min TTL, disabled by default via `PONGHUB_ENABLE_MEMORY_CACHE`)
- **PlayerService** — Loads/normalizes player records; aggregates season stats from match history
- **MatchService** — CRUD for matches; generates sequential IDs; triggers player profile updates
- **SeasonsService** — Active/historical season management; per-season MMR settings
- **MatchController** — Coordinates match recording, head-to-head stats, and preview data

### Authentication

Custom HMAC-SHA256 token-based auth (not a third-party library):
1. User submits shared secret code → POST `/backend/auth/login`
2. Server validates with `crypto.timingSafeEqual()`, signs a token
3. Client stores token in localStorage, sends as `X-Ponghub-Token` header
4. All write endpoints call `requireAuthToken()` — reads are unauthenticated

### Rating System

ELO variant defined in `lib/elo.ts`:
- Initial rating: 400 (configurable per season)
- Base K-factor: 64, scaled 1.0×–1.5× by score margin
- Ratings are **recalculated on demand** from full match history — not stored per player

### Player Stats

Stats are aggregated from match history per season, not persisted independently. The `PlayerService` replays all season matches to compute `wins`, `losses`, `finalElo`, `bestElo`, `worstElo`, and `matchups` (head-to-head records).

## Environment Variables

### Local Development

```env
KV_USE_LOCAL_REDIS=1
REDIS_URL=redis://localhost:6379
```

### Required for Production

```env
KV_REST_API_URL=          # Upstash REST endpoint
KV_REST_API_TOKEN=        # Upstash token
PONGHUB_SHARED_SECRET=    # Enables write auth (empty = auth disabled)
PONGHUB_AUTH_SECRET=      # Token signing key
```

### Optional

```env
PONGHUB_AUTH_TOKEN_TTL_SECONDS=604800   # Default: 7 days
PONGHUB_ENABLE_MEMORY_CACHE=1           # In-memory list cache
NEXT_PUBLIC_API_BASE_URL=/backend       # Client-side API prefix
NEXT_PUBLIC_ELO_BASE_COEFFICIENT=64
NEXT_PUBLIC_RATING_TIER_BASE=150
NEXT_PUBLIC_RATING_TIER_INCREMENT=100
```

## Data Archive

`data_archive/` contains historical season exports committed to git by a daily GitHub Actions workflow (`.github/workflows/kv-backup.yml`). This is a backup mechanism, not source-of-truth for the app.

## Important Patterns

- **Server-only code** lives in `lib/server/` and is marked with `"use server"`. Never import server-only modules from client components.
- **Stats are derived, not stored.** Match records are the source of truth; player stats are computed from them on read.
- **Legacy data normalization** happens in `PlayerService.loadPlayers()` — old player record formats are upgraded on load.
- **Error hierarchy**: `ServerError`, `UnauthorizedError`, `NotFoundError` in `lib/server/errors.ts`.
