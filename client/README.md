PongHub is a Next.js 16 app-router project with API routes (BFF) backed by Vercel KV (Upstash Redis).

## Caching and storage

The BFF reads/writes lists from Vercel KV (Upstash Redis). An optional in-memory list cache exists for local reuse but is disabled by default to avoid stale data across server instances. CDN caching is applied only for unauthenticated reads; authenticated reads are `no-store`.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

API routes live under `app/backend/*` and are consumed by the UI at `/backend/*`.

### Environment

#### Local development (local Redis)

Minimum required variables in `.env.local`:

- `KV_USE_LOCAL_REDIS=1`
- `REDIS_URL` (e.g. `redis://localhost:6379`)

#### Production (Vercel KV / Upstash)

Minimum required variables:

- `KV_REST_API_URL`
- `KV_REST_API_TOKEN` (read and write requests)

**Token Strategy:** Set different tokens per environment for security:
- **Preview/Development:** Use a read-only token to protect shared backend
- **Production:** Use a write-capable token for full access

`KV_URL` is not used by the current REST client.

#### Recommended security variables

- `PONGHUB_SHARED_SECRET` (enables write auth; if empty, auth is disabled)
- `PONGHUB_AUTH_SECRET` (signing key override)
- `PONGHUB_AUTH_TOKEN_TTL_SECONDS` (token lifetime; default 7 days)
- `PONGHUB_ENABLE_MEMORY_CACHE` (optional; set to `1` to enable in-memory list cache)

### Local Redis (Docker)

If you want local development to use a Redis instance instead of Upstash/Vercel KV, you can run Redis via Docker and point `REDIS_URL` at it.

1. Start Redis (ephemeral, resets on container restart):

```bash
pnpm --dir client redis:up
```

2. Configure your env to prefer local Redis (for example in `client/.env.local`):

```dotenv
KV_USE_LOCAL_REDIS=1
REDIS_URL=redis://localhost:6379
```

3. (Optional) Seed sample data:

```bash
pnpm --dir client redis:seed
```

4. Run the app:

```bash
pnpm --dir client dev
```

To stop the Redis container:

```bash
pnpm --dir client redis:down
```

## Deploy on Vercel

Set the project root to `client/` and add the same env vars in Vercel.
