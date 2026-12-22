import path from "node:path";
import { defineConfig } from "vitest/config";
import { vitestPool, vitestWorkers } from "./scripts/local-load.mjs";

const { pool, execArgv } = vitestPool();

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
      "server-only": path.resolve(__dirname, "tests/unit/mocks/server-only.ts"),
    },
  },
  test: {
    environment: "node",
    // A worktree's Redis namespace must not leak into tests that read storage
    // keys: a shell with PONGHUB_KEY_PREFIX set failed 17 of them. Tests that
    // need a prefix stub it themselves.
    env: {
      PONGHUB_KEY_PREFIX: "",
      // Better Auth reads these when lib/server/accounts/betterAuth.ts is loaded.
      BETTER_AUTH_SECRET: "vitest-better-auth-secret-0123456789abcdef",
      BETTER_AUTH_URL: "http://localhost:3000",
    },
    // Worker threads instead of child processes: the full suite runs in ~12s
    // instead of ~60s on Windows, fast enough for agent hooks to run it all.
    // CI uses forks with --no-wasm-code-gc, which stops Node 24's V8 crash
    // ("jit_page.has_value()", exit 133, #457). See vitestPool().
    pool,
    execArgv,
    // Locally at most PONGHUB_VITEST_WORKERS threads (default 6): one per core
    // peaked at 8.8 GB with two agents on the laptop (#407).
    maxWorkers: vitestWorkers(),
    coverage: {
      provider: "v8",
      include: ["app/**", "components/**", "lib/**", "features/**"],
      reporter: ["text-summary", "json-summary", "html"],
      // Floors just under what the suite reaches today, per area. Raise them
      // when coverage goes up; never lower them to make a change pass. UI in
      // components/ and app pages is covered by e2e, which this can't see.
      thresholds: {
        "app/backend/**": { lines: 92, branches: 88 },
        "lib/server/services/**": { lines: 95, branches: 70 },
        "features/**": { lines: 95, branches: 80 },
        "lib/*.ts": { lines: 88, branches: 68 },
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts", "tests/unit/**/*.test.tsx"],
        },
      },
      {
        // Route handlers over an in-memory Redis; see tests/integration/setup.ts.
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          setupFiles: ["tests/integration/setup.ts"],
          // Better Auth registers its social providers when the app's instance is
          // built, from these (#359, #360; fake values, the providers are
          // tests/integration/harness/github.ts and oidc.ts). setup.ts clears them
          // before every test, so each is off unless a test turns it on with
          // configureGitHub() or configureOidc().
          env: {
            GITHUB_CLIENT_ID: "gh-client-id",
            GITHUB_CLIENT_SECRET: "gh-client-secret",
            GOOGLE_CLIENT_ID: "google-client-id",
            GOOGLE_CLIENT_SECRET: "google-client-secret",
            MICROSOFT_CLIENT_ID: "microsoft-client-id",
            MICROSOFT_CLIENT_SECRET: "microsoft-client-secret",
          },
        },
      },
    ],
  },
});
