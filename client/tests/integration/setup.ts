import { afterEach, beforeEach, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { fakeRedisStore } from "./harness/fakeRedis";
import { resetFeatureToggleCache } from "@/lib/featureToggles";

vi.mock("@/lib/server/redis", () => import("./harness/fakeRedis"));
// Better Auth's Postgres: PGlite in memory, a fresh database per test file (#351).
vi.mock("@/lib/server/accounts/database", () => import("./harness/authDatabase"));
// after() needs a request Next is serving; the harness queues the tasks and runs them
// once the response is back (harness/after.ts). The rest of next/server is real.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (await import("./harness/after")).after,
}));

// Real Argon2id costs 19 MiB and ~70 ms a hash; a sign-in test makes dozens. The
// routes hash with cheap parameters here instead. The production parameters, the
// format and re-hashing are covered by tests/unit/passwords.test.ts and userService.test.ts.
vi.mock("@/lib/server/accounts/passwords", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/server/accounts/passwords")>();
  const cheap: import("@/lib/server/accounts/passwords").HashPolicy = { algorithm: "argon2id", memory: 256, passes: 2, parallelism: 1 };
  return {
    ...real,
    defaultPolicy: () => cheap,
    hashPassword: (password: string, policy = cheap) => real.hashPassword(password, policy),
    verifyPassword: (password: string, stored: string, policy = cheap) => real.verifyPassword(password, stored, policy),
  };
});

beforeEach(() => {
  fakeRedisStore.clear();
  vi.stubEnv("PONGHUB_SHARED_SECRET", SHARED_SECRET);
  // Account sessions are signed only with this (#280), never with the shared code.
  vi.stubEnv("PONGHUB_AUTH_SECRET", "integration-auth-secret");
  // Accounts are off in production (lib/featureToggles.ts); the suite tests them on,
  // and accounts.test.ts checks that turning them off hides every account route.
  vi.stubEnv("NEXT_PUBLIC_TOGGLE_ACCOUNTS", "true");
  resetFeatureToggleCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
