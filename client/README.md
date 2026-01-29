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

## Deploy on Vercel

Set the project root to `client/` and add the same env vars in Vercel.
