import { defineConfig } from "@playwright/test";
import { localWorkers } from "./scripts/local-load.mjs";
// Each git worktree gets its own port, so reuseExistingServer only ever finds
// this worktree's dev server, never another agent's. See scripts/worktree-env.mjs.
import { currentWorktreeEnv } from "./scripts/worktree-env.mjs";
import { loadSharedSecret } from "./tests/e2e/support/shared-secret";

const sharedSecret = loadSharedSecret();
// Locally, e2e runs against a fresh production build on this worktree's e2e
// port (scripts/e2e-server.mjs). PLAYWRIGHT_DEV=1 uses the worktree's dev
// server instead: faster to iterate, but dev-mode reloads can abort navigations.
const useDevServer = process.env.PLAYWRIGHT_DEV === "1";
const worktree = currentWorktreeEnv();
const localUrl = `http://127.0.0.1:${useDevServer ? worktree.port : worktree.e2ePort}`;
// tests/e2e/accounts/ needs the `accounts` toggle on: playwright.accounts.config.ts.
const ACCOUNTS = /[\\/]accounts[\\/]/;

export default defineConfig({
  testDir: "./tests/e2e",
  // Creates each worker's own players before any test runs (tests/e2e/support).
  globalSetup: "./tests/e2e/support/global-setup.ts",
  timeout: 30_000,
  // Locally PONGHUB_LOCAL_WORKERS (default 2), so a run leaves the laptop usable (scripts/local-load.mjs).
  workers: process.env.CI ? 4 : localWorkers(),
  fullyParallel: true,
  // No retries: a test that only passes on the second try is a failure that
  // CI would otherwise hide. Traces are kept for failed tests instead.
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  expect: {
    timeout: 10_000,
  },
  // Specs run in parallel on their own data. Specs that change global state
  // (seasons, settings) are named *.serial.spec.ts and run alone afterwards.
  projects: [
    { name: "parallel", testIgnore: [/\.serial\.spec\.ts$/, ACCOUNTS] },
    { name: "serial", testMatch: /\.serial\.spec\.ts$/, testIgnore: ACCOUNTS, dependencies: ["parallel"], workers: 1 },
  ],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? localUrl,
    trace: "retain-on-failure",
  },
  // PLAYWRIGHT_BASE_URL means the app is already running (CI starts a
  // production build), so don't spawn one.
  webServer: process.env.PLAYWRIGHT_BASE_URL ? undefined : {
    command: useDevServer ? "pnpm dev" : "node scripts/e2e-server.mjs",
    cwd: "./",
    url: localUrl,
    // Never reuse a production server: it could be a build of older code.
    reuseExistingServer: useDevServer,
    timeout: useDevServer ? 60_000 : 240_000,
    env: {
      ...process.env,
      PONGHUB_SHARED_SECRET: sharedSecret,
    },
  },
});
