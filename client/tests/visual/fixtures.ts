import { test as base, expect, type Page } from "@playwright/test";
import type { ThemeName } from "@/lib/themes";
import { THEME_COOKIE } from "@/lib/themes";
import { VISUAL_NOW } from "./constants.mjs";

export type VisualOptions = { theme: ThemeName };

/** Each project picks a theme the way a visitor does: the theme cookie. */
export const test = base.extend<VisualOptions>({
  theme: ["isak", { option: true }],
  page: async ({ page, context, theme, baseURL }, provide) => {
    await context.addCookies([{ name: THEME_COOKIE, value: theme, url: baseURL! }]);
    // Same instant the server is frozen at (tests/visual/freeze-time.mjs).
    await page.clock.setFixedTime(VISUAL_NOW);
    await provide(page);
  },
});

/** Loads a route and waits until nothing about it is still moving. */
export async function openStable(page: Page, path: string) {
  await page.goto(path, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  // Recharts animates in JS, which `animations: "disabled"` can't stop.
  await page.addStyleTag({ content: ".recharts-wrapper * { transition: none !important; }" });
}

export { expect };
