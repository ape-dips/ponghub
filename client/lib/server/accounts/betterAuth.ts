// Better Auth (#364), the library that takes over sign-up, sign-in and sessions
// from the hand-written accounts code. So far only its database (#351): no routes
// call it yet, and nothing changes for users. `pnpm db:migrate` creates its tables
// from this file (the `auth` CLI reads it).
//
// It reads BETTER_AUTH_SECRET and BETTER_AUTH_URL itself. `pnpm dev` and the e2e
// servers set local defaults (scripts/worktree-env.mjs); deploys set them in Vercel.
// No "server-only" import here: the CLI loads this file outside Next.js. It's
// server code all the same (lib/server/).
import { betterAuth } from "better-auth";
import { authDatabase } from "@/lib/server/accounts/database";

export const auth = betterAuth({
  // Our API lives under /backend, not Better Auth's default /api.
  basePath: "/backend/auth",
  database: authDatabase(),
});
