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

/** Creates Better Auth's tables, as `pnpm db:migrate` does on a real database. */
export async function migrateAuthDatabase(): Promise<void> {
  const { auth } = await import("@/lib/server/accounts/betterAuth");
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
}

/** The tables in this test file's database, sorted. */
export async function authTables(): Promise<string[]> {
  const { rows } = await pglite().query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' order by table_name",
  );
  return rows.map((row) => row.table_name);
}
