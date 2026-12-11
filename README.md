# PongHub

Simple table tennis tracker built with Next.js (app router) and a Vercel KV (Upstash Redis) backend-for-frontend.

**How ratings and tournament seeding work:** [docs/how-it-works.md](docs/how-it-works.md). It covers the ELO formula, the group draw, the tie-breaks and who can change what, with links to the code.

## Stack

- Next.js 16 app router UI + API routes in `client/`
- TypeScript + Tailwind UI components
- Vercel KV (Upstash Redis) for persistence

## Caching and storage

The BFF reads/writes lists from Vercel KV (Upstash Redis). An optional in-memory list cache exists for fast local reuse, but it is disabled by default to avoid stale data across server instances. CDN caching is applied only for unauthenticated reads; authenticated reads are `no-store`.

## Prerequisites

- Node.js 20 with `pnpm` (Corepack included in Node 20)

## Environment

### Local development (local Redis)

Minimum required variables:

- `KV_USE_LOCAL_REDIS=1`
- `REDIS_URL` (e.g. `redis://localhost:6379`)

### Production (Vercel KV / Upstash)

Minimum required variables:

- `KV_REST_API_URL`
- `KV_REST_API_TOKEN` (read and write requests)

**Token Strategy:** Set different tokens per environment for security:
- **Preview/Development:** Use a read-only token to protect shared backend
- **Production:** Use a write-capable token for full access

`KV_URL` is not used by the current REST client.

### Recommended security variables

- `PONGHUB_SHARED_SECRET` (enables write auth; if empty, auth is disabled)
- `PONGHUB_AUTH_SECRET` (signing key override)
- `PONGHUB_AUTH_TOKEN_TTL_SECONDS` (token lifetime; default 7 days)

### Voice recording (optional)

`AZURE_SPEECH_ENDPOINT` and `AZURE_SPEECH_KEY` turn on recording matches by voice at `/match/voice`; `AZURE_OPENAI_*` adds an LLM for sentences the rules can't read. See [docs/voice-recording.md](docs/voice-recording.md).

## Authentication

- Set `PONGHUB_SHARED_SECRET` to a strong passphrase. The API issues short-lived session tokens when this code is supplied.
- Set `PONGHUB_AUTH_SECRET` to use a dedicated signing key (defaults to one derived from `PONGHUB_SHARED_SECRET`) and `PONGHUB_AUTH_TOKEN_TTL_SECONDS` to adjust token lifetime (default 7 days).
- Clients must include the issued token in the `X-Ponghub-Token` header for any POST/PUT/PATCH/DELETE request. The web UI provides a "Sign in" button that stores the token locally and attaches it to subsequent requests.

## Running Locally

1. Install dependencies:
   ```pwsh
   pnpm --dir client install
   ```
2. Launch the dev server:
   ```pwsh
   pnpm --dir client dev
   ```

Visit `http://localhost:3000` for the UI. Requests from the browser go through `/backend/*` and are handled by Next.js route handlers.

## Notes

- Shared types live in `client/lib/types.ts`.
- Analytics and insights derive from helpers in `client/lib/playerStats.ts`.
