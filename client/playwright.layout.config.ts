import { defineConfig } from "@playwright/test";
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
