import { getMigrations } from "better-auth/db/migration";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/server/accounts/betterAuth";
import { authTables, migrateAuthDatabase } from "../integration/harness/authDatabase";
import { fakeMail } from "../integration/harness/mail";
import { testPassword } from "../fixtures/passwords";

// Postgres in memory (PGlite), as the integration harness gives every test file.
vi.mock("@/lib/server/accounts/database", () => import("../integration/harness/authDatabase"));
// Redis in memory: a new user gets its account record there (#354).
vi.mock("@/lib/server/redis", () => import("../integration/harness/fakeRedis"));
// What the app handed to Next's after(), to run once the response is sent.
const afterTasks = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: Promise<unknown>) => afterTasks.push(task),
}));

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

  it("creates its tables in an empty database, and finds nothing to do the second time", async () => {
    // rateLimit (#353): the sign-in and sign-up limits, shared by every server.
    expect(await authTables()).toEqual(["account", "rateLimit", "session", "user", "verification"]);

    const again = await getMigrations(auth.options);
    expect(again.toBeCreated).toEqual([]);
    expect(again.toBeAdded).toEqual([]);
  });
});

describe("the verification email (#353)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("goes out after the response, so a slow send doesn't hold up sign-up", async () => {
    let answer = () => {};
    const mail = fakeMail({ until: new Promise<void>((resolve) => (answer = resolve)) });

    const res = await auth.handler(
      new Request("http://localhost:3000/backend/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
        body: JSON.stringify({ email: "ola@nordlys.test", password: testPassword(), name: "Ola" }),
      }),
    );

    // Answered while Resend hasn't: the email is left to after().
    expect(res.status).toBe(200);
    expect(mail.sent).toEqual([]);
    expect(afterTasks).toHaveLength(1);

    answer();
    await Promise.all(afterTasks);
    expect(mail.to("ola@nordlys.test").map((m) => m.subject)).toEqual(["Verify your email for PongHub"]);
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
    expect(pool.options.idleTimeoutMillis).toBe(5000);
    await pool.end();
  });
});
