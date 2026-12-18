// Stands in for lib/server/accounts/database.ts (see setup.ts): Better Auth's
// Postgres, in memory with PGlite. Vitest gives every test file its own modules,
// so every test file gets its own empty database. Better Auth lists PGlite among
// the Kysely dialects it supports (kysely-pglite-dialect).
import { PGlite } from "@electric-sql/pglite";
import { getMigrations } from "better-auth/db/migration";
import { PGliteDialect } from "kysely-pglite-dialect";

let database: PGlite | null = null;
const pglite = () => (database ??= new PGlite());

export function authDatabase() {
  // transaction: as Better Auth sets it for a pg Pool, so tests run the same queries as production.
  return { dialect: new PGliteDialect(pglite()), type: "postgres" as const, transaction: true };
}

let migrated: Promise<void> | null = null;

/**
 * Creates Better Auth's tables, as `pnpm db:migrate` does on a real database.
 * Once per test file: the harness's sign-up calls it too.
 */
export function migrateAuthDatabase(): Promise<void> {
  return (migrated ??= (async () => {
    const { auth } = await import("@/lib/server/accounts/betterAuth");
    const { runMigrations } = await getMigrations(auth.options);
    await runMigrations();
  })());
}

/**
 * Empties Better Auth's tables, as setup.ts empties Redis before every test, so
 * a test can sign up an email an earlier test used. Nothing to do before the
 * file has created them.
 */
export async function resetAuthDatabase(): Promise<void> {
  if (!migrated) return;
  await migrated;
  const tables = await authTables();
  if (tables.length) await pglite().query(`truncate ${tables.map((table) => `"${table}"`).join(", ")} cascade`);
}

/** The tables in this test file's database, sorted. */
export async function authTables(): Promise<string[]> {
  const { rows } = await pglite().query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' order by table_name",
  );
  return rows.map((row) => row.table_name);
}

/**
 * Deletes a user straight from Better Auth's tables, sessions and accounts with
 * it, the way the stores drift when the accounts database is reset and Redis
 * isn't (#354). Not something the API does.
 */
export async function deleteAuthUser(id: string): Promise<void> {
  const db = pglite();
  await db.query(`delete from "session" where "userId" = $1`, [id]);
  await db.query(`delete from "account" where "userId" = $1`, [id]);
  await db.query(`delete from "user" where "id" = $1`, [id]);
}
