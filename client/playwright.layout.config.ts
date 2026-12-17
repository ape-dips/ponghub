import { defineConfig } from "@playwright/test";
import { localWorkers } from "./scripts/local-load.mjs";
import { selectedViewports, VIEWPORTS } from "./tests/design/viewports";

/**
 * Layout checks: every page route at 320–1920px wide with the office, stress
 * and empty datasets, failing on measurable breakage (tests/design/layout.spec.ts).
 *
 *   pnpm test:layout
 *
 * Global setup builds if needed and starts one app per dataset on a free port
 * with its own Redis prefix, so it runs next to e2e, visual and other worktrees.
 * DESIGN_VIEWPORTS / DESIGN_DATASETS narrow the run (comma-separated).
 */
export default defineConfig({
  testDir: "./tests/design",
  testMatch: "layout.spec.ts",
  globalSetup: "./tests/design/global-setup.ts",
  timeout: 60_000,
  // Locally PONGHUB_LOCAL_WORKERS (default 2, scripts/local-load.mjs), not
  // Playwright's half-the-cores (10 on a 20-thread laptop): measured on the
  // owner's laptop, 4 workers ran the full layout checks in 184s against 279s,
  // with 28 fewer browsers and 0.8 GB less memory, and 2 keep the laptop usable
  // while they run (#368). Each worker drives a browser against three local
  // servers, so more workers only contend. CI keeps the default (2 on a 4-core runner).
  workers: localWorkers(),
  fullyParallel: true,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  outputDir: "test-results/layout",
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report/layout" }]] : "list",
  use: {
    locale: "en-US",
    timezoneId: "UTC",
    colorScheme: "dark",
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  projects: selectedViewports(process.env.DESIGN_VIEWPORTS).map((name) => ({ name, use: { ...VIEWPORTS[name] } })),
});
