PongHub is a Next.js 16 app-router project with API routes (BFF) backed by Vercel KV (Upstash Redis).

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

Set the Vercel KV env vars in `.env.local`:

- `KV_REST_API_URL`
- `KV_REST_API_READ_ONLY_TOKEN` (read-only requests)
- `KV_REST_API_TOKEN` (write requests)

`KV_URL` is not used by the current REST client.

Optional auth env vars:

- `PONGHUB_SHARED_SECRET`
- `PONGHUB_AUTH_SECRET`
- `PONGHUB_AUTH_TOKEN_TTL_SECONDS`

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
