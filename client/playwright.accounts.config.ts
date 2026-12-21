import { defineConfig } from "@playwright/test";
import { localWorkers } from "./scripts/local-load.mjs";
import { currentWorktreeEnv } from "./scripts/worktree-env.mjs";
import { loadSharedSecret } from "./tests/e2e/support/shared-secret";

// e2e for the account UI (#267), which only exists with the `accounts` toggle
// on. NEXT_PUBLIC_* is inlined at build time, so these specs run against their
// own production build (.next-accounts) on this worktree's accounts port, with
// their own Redis namespace (scripts/e2e-server.mjs --accounts). The main e2e
// run stays toggle-off, like production. `pnpm test:e2e:accounts` builds it.
//
// Always its own server, also in CI: PLAYWRIGHT_BASE_URL points at the
// toggle-off app there.

const sharedSecret = loadSharedSecret();
const { accountsPort } = currentWorktreeEnv();
const url = `http://127.0.0.1:${accountsPort}`;
// The browser uses `localhost`: `next start` builds request.url from its own
// hostname (localhost), and the account routes' same-origin check compares
// Origin with it, so pages on 127.0.0.1 get 403 "Cross-site request refused".
const baseURL = `http://localhost:${accountsPort}`;

export default defineConfig({
  testDir: "./tests/e2e/accounts",
  timeout: 30_000,
  // Locally PONGHUB_LOCAL_WORKERS (default 2, scripts/local-load.mjs).
  workers: process.env.CI ? 2 : localWorkers(),
  fullyParallel: true,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  expect: { timeout: 10_000 },
  outputDir: "test-results/accounts",
  // Specs that change state every other spec sees (the legacy league's move,
  // #414) are named *.serial.spec.ts and run alone afterwards, as in the main config.
  projects: [
    { name: "accounts", testIgnore: /\.serial\.spec\.ts$/ },
    { name: "accounts-serial", testMatch: /\.serial\.spec\.ts$/, dependencies: ["accounts"], workers: 1 },
  ],
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node scripts/e2e-server.mjs --accounts",
    cwd: "./",
    url,
    // Never reuse a production server: it could be a build of older code.
    reuseExistingServer: false,
    timeout: 240_000,
    env: { ...process.env, PONGHUB_SHARED_SECRET: sharedSecret },
  },
});
