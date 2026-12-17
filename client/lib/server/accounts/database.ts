// Better Auth's Postgres (#351): its user, session, account, verification and
// rateLimit tables. Everything else stays in Redis. A pg Pool is what Better
// Auth's docs pass for Postgres; it connects on the first query, so the app builds
// and runs without DATABASE_URL while nothing calls Better Auth (production until #350).
// The integration harness swaps this module for PGlite (tests/integration/harness/authDatabase.ts).
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";
import { databaseUrl } from "@/lib/env";

export function authDatabase(): Pool {
  const pool = new Pool({
    connectionString: databaseUrl() ?? undefined,
    // pg's default is 10 s; Vercel suggests shorter if idle connections linger.
    idleTimeoutMillis: 5000,
  });
  // Vercel Fluid compute (its @vercel/functions docs): closes idle connections
  // before an instance is suspended, instead of leaving them open on Neon.
  // Does nothing outside Vercel.
  attachDatabasePool(pool);
  return pool;
}
