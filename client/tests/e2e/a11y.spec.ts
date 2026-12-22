import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { expectNoA11yViolations } from "./support/axe";
import { waitForHydration } from "./support/hydration";
import { arrow } from "./support/radio";

const VIEWPORTS = [
  { name: "desktop", size: { width: 1280, height: 800 } },
  { name: "mobile", size: { width: 375, height: 700 } },
];

const ROUTES = [
  "/",
  "/players",
  "/players/insights?player=3",
  "/players/compare",
  "/matchup?a=2&b=3",
  "/matchup",
  "/matchup?a=2&b=999999",
  "/match",
  "/match/voice",
  "/history",
  "/stats",
  "/tournament",
  "/whats-new",
  "/privacy",
  "/no-such-page",
];

const open = (page: Page, path: string) => page.goto(path, { waitUntil: "networkidle" });

for (const { name, size } of VIEWPORTS) {
  test.describe(`a11y (${name})`, () => {
    test.use({ viewport: size });

    for (const route of ROUTES) {
      test(`route ${route}`, async ({ page }) => {
        await open(page, route);
        await expectNoA11yViolations(page);
      });
    }

    test("login dialog", async ({ page }) => {
      await open(page, "/");
      await waitForHydration(page);
      await page.getByRole("banner").getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("dialog").waitFor();
      await expectNoA11yViolations(page);
    });

    test("skip link focused", async ({ page }) => {
      await open(page, "/");
      await waitForHydration(page);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
      await expectNoA11yViolations(page);
    });

    test("info toast", async ({ page, players }) => {
      await open(page, `/match?p1=${players[0].id}&p2=${players[1].id}`);
      await waitForHydration(page);
      // The toast closes itself after a few seconds, which a busy machine can
      // spend before axe runs (#235). Sonner holds a toast's timer while the
      // page is hidden, so report the tab as hidden first: the toast then stays
      // until the scan is done.
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      // The auth gate's "Sign in to record matches" toast (#185), from the signed-out form.
      await page.getByRole("button", { name: "Record result" }).click();
      await expect(page.locator("[data-sonner-toast]")).toBeVisible();
      await expectNoA11yViolations(page, "[data-sonner-toaster]");
    });

    test("head-to-head pickers: combobox open", async ({ page }) => {
      await open(page, "/matchup");
      await waitForHydration(page);
      await page.getByRole("combobox", { name: "Player A" }).click();
      await page.locator("[role='option']").first().waitFor();
      await expectNoA11yViolations(page);
    });

    test("insights ELO filters, one moved with the keyboard", async ({ page, rivalry }) => {
      await open(page, `/players/insights?player=${rivalry.ada.id}`);
      await waitForHydration(page);
      const lastMatches = page.getByRole("radiogroup", { name: "Last matches" });
      await lastMatches.getByRole("radio", { name: "20" }).focus();
      await arrow(page, "ArrowRight", lastMatches.getByRole("radio", { name: "50" }));
      await expect(lastMatches.getByRole("radio", { name: "50" })).toBeChecked();
      await expectNoA11yViolations(page);
    });

    test("record-match form: comboboxes open", async ({ page }) => {
      await open(page, "/match");
      await waitForHydration(page);
      const form = page.locator('[data-name="match-form"]');
      await form.getByRole("combobox").first().click();
      await form.locator("[role='option']").first().waitFor();
      await expectNoA11yViolations(page);
    });

    test("record-match form: validation error", async ({ page }) => {
      await open(page, "/match");
      // Submitted before React has hydrated, the form does a plain GET to /match? instead.
      await waitForHydration(page);
      const form = page.locator('[data-name="match-form"]');
      // The submit button is disabled until valid, so Enter-submit reaches validation.
      await form.evaluate((f) => (f as HTMLFormElement).requestSubmit());
      await page.getByText("Pick two different players to record the match.").waitFor();
      await expectNoA11yViolations(page);
    });
  });
}

test.describe("a11y (desktop menus)", () => {
  test.use({ viewport: VIEWPORTS[0].size });

  // #183: an open menu leaves nothing focusable under aria-hidden.
  test("navigation menu open", async ({ page }) => {
    await open(page, "/");
    await page.getByRole("banner").getByRole("button", { name: "More" }).click();
    await page.getByRole("menu").waitFor();
    await expectNoA11yViolations(page);
  });
});

test.describe("a11y (mobile menus)", () => {
  test.use({ viewport: VIEWPORTS[1].size });

  // #183: the open sheet leaves nothing focusable under aria-hidden.
  test("More sheet open", async ({ page }) => {
    await open(page, "/");
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "More" }).click();
    await page.getByRole("dialog", { name: "More" }).waitFor();
    await expectNoA11yViolations(page);
  });
});
