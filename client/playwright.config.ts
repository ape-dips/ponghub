import { defineConfig } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { extractEnvValue } from "./lib/env";
// Each git worktree gets its own port, so reuseExistingServer only ever finds
// this worktree's dev server, never another agent's. See scripts/worktree-env.mjs.
import { LOCAL_SHARED_SECRET, currentWorktreeEnv } from "./scripts/worktree-env.mjs";

const loadSharedSecret = (): string | null => {
  const fromEnv = process.env.PONGHUB_SHARED_SECRET?.trim();
  if (fromEnv) {
    return fromEnv;
  }

  const envPaths = [
    path.resolve(process.cwd(), ".env.local"),
    path.resolve(process.cwd(), "client", ".env.local"),
    path.resolve(__dirname, ".env.local"),
  ];

  for (const envPath of envPaths) {
    try {
      const contents = readFileSync(envPath, "utf8");
      const value = extractEnvValue(contents, "PONGHUB_SHARED_SECRET");
      if (value) {
        process.env.PONGHUB_SHARED_SECRET = value;
        return value;
      }
    } catch {
      continue;
    }
  }

  // Same fallback scripts/dev.mjs gives the dev server, so login works locally.
  process.env.PONGHUB_SHARED_SECRET = LOCAL_SHARED_SECRET;
  return LOCAL_SHARED_SECRET;
};

const sharedSecret = loadSharedSecret();
// Locally, e2e runs against a fresh production build on this worktree's e2e
// port (scripts/e2e-server.mjs). PLAYWRIGHT_DEV=1 uses the worktree's dev
// server instead: faster to iterate, but dev-mode reloads can abort navigations.
const useDevServer = process.env.PLAYWRIGHT_DEV === "1";
const worktree = currentWorktreeEnv();
const localUrl = `http://127.0.0.1:${useDevServer ? worktree.port : worktree.e2ePort}`;

export default defineConfig({
  testDir: "./tests/e2e",
  // Creates each worker's own players before any test runs (tests/e2e/support).
  globalSetup: "./tests/e2e/support/global-setup.ts",
  timeout: 30_000,
  workers: 4,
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
    { name: "parallel", testIgnore: /\.serial\.spec\.ts$/ },
    { name: "serial", testMatch: /\.serial\.spec\.ts$/, dependencies: ["parallel"], workers: 1 },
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
      ...(sharedSecret ? { PONGHUB_SHARED_SECRET: sharedSecret } : {}),
    },
  },
});
