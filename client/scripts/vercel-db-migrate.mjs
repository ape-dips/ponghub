// Better Auth's tables on Vercel (#372): the `build` script runs this before
// `next build`, so every deploy creates or updates the tables in its own
// database (Neon: production on main, previews on the shared preview branch).
// It's the same pinned `auth migrate` CLI as `pnpm db:migrate` (local-db.mjs),
// which only creates tables and adds columns and indexes, never drops: a preview
// built from an older branch can't break the shared preview database.
//
// It runs only on Vercel (VERCEL_ENV set) and only with a database URL, over
// Neon's direct connection (DATABASE_URL_UNPOOLED, which Neon's Vercel
// integration sets next to DATABASE_URL) because migrations through the pooler
// are discouraged. Local builds and CI skip it with one line; a failed migration
// fails the build.
//
// The CLI loads betterAuth.ts outside the app, where next.config.ts hasn't built
// in the committed .env.vercel.<env> values, so they're passed to it here
// (production's BETTER_AUTH_URL, #373; without it Better Auth logs "Base URL is
// not set"). A value set in the Vercel project still wins. lib/vercelEnv.ts is
// imported only then: Node warns about its module type, and local builds and CI
// skip the step.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { migrate } from "./local-db.mjs";

const readCommitted = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

const PREFIX = "Better Auth tables:";

/** The database to migrate on this build, or null when the step is skipped. */
export function migrationUrl(env) {
  if (!env.VERCEL_ENV) return null;
  return env.DATABASE_URL_UNPOOLED?.trim() || env.DATABASE_URL?.trim() || null;
}

/** Runs the step. Resolves to the exit code: 0 when migrated or skipped, 1 when the migration failed. */
export async function runVercelMigration(env, { migrate: run = migrate, log = console.log } = {}) {
  if (!env.VERCEL_ENV) {
    log(`${PREFIX} skipped, not a Vercel build`);
    return 0;
  }
  const url = migrationUrl(env);
  if (!url) {
    log(`${PREFIX} skipped, no DATABASE_URL_UNPOOLED or DATABASE_URL on this ${env.VERCEL_ENV} build`);
    return 0;
  }
  log(`${PREFIX} migrating the ${env.VERCEL_ENV} database at ${new URL(url).host}`);
  const { vercelEnvFor } = await import("../lib/vercelEnv.ts");
  if (run(url, { ...env, ...vercelEnvFor(env, readCommitted) })) return 0;
  log(`${PREFIX} the migration failed, so the build stops (see the output above)`);
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exitCode = await runVercelMigration(process.env, { log: (line) => console.log(line) });
}
