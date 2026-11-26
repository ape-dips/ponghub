import { defineConfig, devices } from "@playwright/test";
import { themes } from "./lib/themes";
import { LOCAL_SHARED_SECRET } from "./scripts/worktree-env.mjs";
import { VISUAL_PORT } from "./tests/visual/constants.mjs";
import type { VisualOptions } from "./tests/visual/fixtures";

/**
 * Visual regression: `toHaveScreenshot` of every route, per viewport and theme.
 * Not part of `pnpm test:e2e`. Baselines are Linux-only and made in CI
 * (.github/workflows/visual-baselines.yml), so fonts render the same.
 *
 *   pnpm test:visual
 *
 * Runs against its own production server (tests/visual/serve.mjs): frozen
 * clock, fixed seed data in its own Redis prefix, nothing else writing to it.
 */
process.env.PONGHUB_SHARED_SECRET ||= LOCAL_SHARED_SECRET;
const baseURL = `http://127.0.0.1:${VISUAL_PORT}`;

const viewports = {
  desktop: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
  mobile: { ...devices["Pixel 7"] },
};

export default defineConfig<VisualOptions>({
  testDir: "./tests/visual",
  globalSetup: "./tests/visual/global-setup.ts",
  timeout: 60_000,
  workers: 4,
  fullyParallel: true,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  // No {platform} suffix: there is one set of baselines, the Linux one.
  snapshotPathTemplate: "{testDir}/__screenshots__/{projectName}/{arg}{ext}",
  expect: {
    toHaveScreenshot: {
      animations: "disabled",
      caret: "hide",
      scale: "css",
      maxDiffPixels: 0,
      // Full-page shots of /history (every match) take seconds on a CI runner,
      // and updating needs two identical shots in a row. Time, not tolerance.
      timeout: 30_000,
    },
  },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    locale: "en-US",
    timezoneId: "UTC",
    colorScheme: "dark",
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  projects: Object.entries(viewports).flatMap(([viewport, device]) =>
    // Every shipped theme (lib/themes): each one is a visitor-selectable look.
    (Object.keys(themes) as (keyof typeof themes)[]).map((theme) => ({
      name: `${viewport}-${theme}`,
      use: { ...device, theme },
    })),
  ),
  webServer: {
    command: "node tests/visual/serve.mjs",
    url: baseURL,
    // Always a fresh server: it reseeds on start, and globalSetup adds to that.
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
