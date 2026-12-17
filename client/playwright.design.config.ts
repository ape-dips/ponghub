import { defineConfig } from "@playwright/test";
import { ACTIVE_THEME, themes, type ThemeName } from "./lib/themes";
import { localWorkers } from "./scripts/local-load.mjs";
import type { DesignOptions } from "./tests/design/fixtures";
import { selectedViewports, VIEWPORTS } from "./tests/design/viewports";

/**
 * Design shots for the designer agent: screenshots and layout measurements of
 * every page and open state (tests/design/shots.spec.ts). Run it through
 *
 *   pnpm design:shots [--routes affected] [--themes all] …   (scripts/design-shots.mjs)
 *
 * which also writes design-shots/<label>/summary.md and index.html. Works on
 * any OS: nothing is compared pixel for pixel.
 */
const allThemes = Object.keys(themes) as ThemeName[];
const pickedThemes = process.env.DESIGN_THEMES;
const themeList =
  pickedThemes === "all" ? allThemes : pickedThemes ? (pickedThemes.split(",") as ThemeName[]) : [ACTIVE_THEME];
const unknown = themeList.filter((t) => !allThemes.includes(t));
if (unknown.length) throw new Error(`Unknown theme(s) ${unknown.join(", ")}. Use: ${allThemes.join(", ")}`);

export default defineConfig<DesignOptions>({
  testDir: "./tests/design",
  testMatch: "shots.spec.ts",
  globalSetup: "./tests/design/global-setup.ts",
  globalTeardown: "./tests/design/write-index.ts",
  timeout: 90_000,
  // Locally PONGHUB_LOCAL_WORKERS (default 2), as for the layout checks, which
  // share this setup (see playwright.layout.config.ts).
  workers: localWorkers(),
  fullyParallel: true,
  retries: 0,
  outputDir: "test-results/design",
  reporter: "dot",
  use: {
    locale: "en-US",
    timezoneId: "UTC",
    colorScheme: "dark",
    reducedMotion: "reduce",
  },
  projects: selectedViewports(process.env.DESIGN_VIEWPORTS).flatMap((viewport) =>
    themeList.map((theme) => ({ name: `${viewport}-${theme}`, use: { ...VIEWPORTS[viewport], theme } })),
  ),
});
