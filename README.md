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

### Sample accounts (local only)

`pnpm --dir client redis:seed` (and `pnpm dev` on an empty namespace) seeds the current worktree's own Redis prefix and Postgres database (the main checkout's in the main checkout) and also creates accounts and leagues, so the account and settings pages have something to show with `NEXT_PUBLIC_TOGGLE_ACCOUNTS=true`. Every account signs in with the password **`ponghub-seed`**. It's public, so it is only ever in local data. Previews get the sample league from `pnpm redis:seed:preview` but no accounts (#398): sign up your own there. The email accounts are Better Auth users in the worktree's Postgres, so Postgres must be running with its tables (`pnpm redis:up`; `pnpm dev` migrates); without it the seed writes the leagues and skips the sign-ins with a warning. Seeds from before #356 can't sign in: reseed once.

| Email | Name | Site admin | Tromsø (the legacy league) | Lunsjligaen |
|-------|------|------------|----------------------------|-------------|
| `siteadmin@example.com` | Marius | yes (stored, removable in the UI) | admin | |
| `admin@example.com` | Ida | | admin | member |
| `lunsj-admin@example.com` | Jørgen | | member | admin (its only one) |
| `member@example.com` | Siri | | member | member |
| `aase@example.com` | Åse | | member | |
| `stian@example.com` | Stian | | | member |
| `noleague@example.com` | Kaja | | | |
| _(GitHub, no email)_ | Kristoffer | | member | |

- Lunsjligaen is at `/league/seed-lunsj` with 6 players and 30 matches. Its invite code is `smashserve`. Tromsø's code is the shared access code (`ponghub-local` unless `client/.env.local` sets `PONGHUB_SHARED_SECRET`).
- Accounts and players (#332): in Lunsjligaen each account is linked to the player with its name, so renaming the account renames the player. In Tromsø nobody is linked yet, like production when accounts arrive: its players have the same names, and Tromsø's admins link them in League settings > Members.
- Kristoffer was made with GitHub before Better Auth, so he has no email, password or Better Auth account and can't sign in. He shows how member lists look for those accounts.
- To see a site admin "Set on the server", add `PONGHUB_SITE_ADMINS=user:seed-ida` to `client/.env.local`.
- `--dataset stress` has the same accounts plus 40 members with awkward names in Tromsø (`stress-01@example.com` to `stress-40@example.com`), and its second league is called "Torsdagsligaen for spesielt interesserte bordtennisspillere" (`/league/seed-torsdag`, invite code `servexyz23`). `--dataset empty` has only Marius, a site admin in no league.
- Reseeding replaces only the seed's own accounts and leagues (ids starting with `seed-`). Accounts you made yourself stay.

## Notes

- Shared types live in `client/lib/types.ts`.
- Analytics and insights derive from helpers in `client/lib/playerStats.ts`.
