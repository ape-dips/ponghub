import { getMigrations } from "better-auth/db/migration";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/server/accounts/betterAuth";
import { authTables, migrateAuthDatabase } from "../integration/harness/authDatabase";

// Postgres in memory (PGlite), as the integration harness gives every test file.
vi.mock("@/lib/server/accounts/database", () => import("../integration/harness/authDatabase"));

describe("Better Auth (#351)", () => {
  // As `pnpm db:migrate` does. Better Auth refuses requests until its tables exist.
  beforeAll(migrateAuthDatabase);

  it("answers under /backend/auth, not Better Auth's default /api/auth", async () => {
    const ours = await auth.handler(new Request("http://localhost:3000/backend/auth/ok"));
    expect(ours.status).toBe(200);
    expect(await ours.json()).toEqual({ ok: true });

    const theirs = await auth.handler(new Request("http://localhost:3000/api/auth/ok"));
    expect(theirs.status).toBe(404);
  });

  it("creates its four tables in an empty database, and finds nothing to do the second time", async () => {
    expect(await authTables()).toEqual(["account", "session", "user", "verification"]);

    const again = await getMigrations(auth.options);
    expect(again.toBeCreated).toEqual([]);
    expect(again.toBeAdded).toEqual([]);
  });
});

describe("authDatabase", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("connects to DATABASE_URL", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://u:p@db:5432/x");
    const { authDatabase: real } = await vi.importActual<typeof import("@/lib/server/accounts/database")>(
      "@/lib/server/accounts/database",
    );
    const pool = real();
    expect(pool.options.connectionString).toBe("postgres://u:p@db:5432/x");
    await pool.end();
  });
});
