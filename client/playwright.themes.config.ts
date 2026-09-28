import { defineConfig } from "@playwright/test";

/**
 * Renders every theme in lib/themes across the main pages and saves
 * screenshots to test-results/theme-previews/. Not part of `pnpm test`.
 *
 *   pnpm theme:preview
 */
export default defineConfig({
  testDir: "./tests/themes",
  timeout: 60_000,
  workers: 2,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    viewport: { width: 1280, height: 900 },
  },
  webServer: {
    command: "pnpm dev",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
