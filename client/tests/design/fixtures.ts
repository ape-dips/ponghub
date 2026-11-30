import { test as base, expect, type Page } from "@playwright/test";
import { THEME_COOKIE, type ThemeName } from "@/lib/themes";
import { VISUAL_NOW } from "../visual/constants.mjs";
import { tournamentGroupsRoute, tournamentPath, routes, tournamentRoute } from "./routes.mjs";
import { urlVar, type Dataset } from "./apps";

export type DesignOptions = { theme: ThemeName };

/** Same theme cookie and frozen browser clock as the visual suite. */
export const test = base.extend<DesignOptions>({
  theme: ["isak", { option: true }],
  page: async ({ page, context, theme }, provide) => {
    // Cookies ignore the port, so this covers every dataset's app.
    await context.addCookies([{ name: THEME_COOKIE, value: theme, domain: "127.0.0.1", path: "/" }]);
    await page.clock.setFixedTime(VISUAL_NOW);
    await provide(page);
  },
});

export const appUrl = (dataset: Dataset) => {
  const url = process.env[urlVar(dataset)];
  if (!url) throw new Error(`${urlVar(dataset)} is not set: tests/design/global-setup.ts didn't start ${dataset}`);
  return url;
};

/** Every route; the tournament pages resolve their path at run time (null: the dataset has none). */
export const pages = [
  ...routes.map((r) => ({ name: r.name, path: async () => r.path as string | null })),
  { name: tournamentRoute.name, path: (dataset: Dataset, page: Page) => tournamentPath(page.request, appUrl(dataset)) },
  {
    name: tournamentGroupsRoute.name,
    path: (dataset: Dataset, page: Page) => tournamentPath(page.request, appUrl(dataset), "groups"),
  },
] as { name: string; path: (dataset: Dataset, page: Page) => Promise<string | null> }[];

/** Loads a page and waits until nothing about it is still moving. */
export async function openStable(page: Page, url: string) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: ".recharts-wrapper * { transition: none !important; }" });
}

/** Open states worth checking: dialogs and menus cover the page differently per width. narrowOnly: below 768px, where the nav is a drawer. */
export const STATES = [
  {
    name: "sign-in-dialog",
    path: "/",
    narrowOnly: false,
    open: async (page: Page) => {
      await page.getByRole("button", { name: "Record a match" }).click();
      await page.getByRole("dialog").waitFor();
    },
  },
  {
    name: "nav-drawer",
    path: "/",
    narrowOnly: true,
    open: async (page: Page) => {
      await page.getByRole("button", { name: "Toggle navigation menu" }).click();
      await page.getByRole("menu").waitFor();
    },
  },
  {
    name: "match-form-error",
    path: "/match",
    narrowOnly: false,
    open: async (page: Page) => {
      const form = page.locator('[data-name="match-form"]');
      await form.evaluate((f) => (f as HTMLFormElement).requestSubmit());
      await page.getByText("Pick two different players to record the match.").waitFor();
    },
  },
];

export { expect };
