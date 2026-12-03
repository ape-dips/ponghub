import { defineConfig } from "@playwright/test";
import { currentWorktreeEnv } from "./scripts/worktree-env.mjs";

const localUrl = `http://127.0.0.1:${currentWorktreeEnv().port}`;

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
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? localUrl,
    viewport: { width: 1280, height: 900 },
  },
  webServer: {
    command: "pnpm dev",
    url: localUrl,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
