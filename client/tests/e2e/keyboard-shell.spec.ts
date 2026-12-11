import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { waitForHydration } from "./support/hydration";
import { expectFocusRing } from "./support/keyboard";

// The app shell with the keyboard only (#310): no click() in this file. Focus is
// never hidden under the sticky header or the phone's bottom tab bar, and a skip
// link takes the first Tab straight past the header to the page.

const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1280, height: 900 };

/** Where the focused element sits, against the header's bottom edge and the tab bar's top edge. */
const focusPosition = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    const header = document.querySelector("header");
    const bar = document.querySelector("[data-tab-bar]");
    if (!el || el === document.body || !header || !bar) return null;
    const box = el.getBoundingClientRect();
    return {
      label: `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 40)}"`,
      // The bars, and anything fixed on top of them (the skip link).
      inBars: header.contains(el) || bar.contains(el) || getComputedStyle(el).position === "fixed",
      empty: box.width === 0 || box.height === 0,
      top: box.top,
      bottom: box.bottom,
      headerBottom: header.getBoundingClientRect().bottom,
      barTop: bar.getBoundingClientRect().top,
      scrollY: window.scrollY,
    };
  });

/** Presses `key` up to `max` times and checks every focused element in the page is clear of both bars. */
const tabThroughPage = async (page: Page, key: "Tab" | "Shift+Tab", max: number) => {
  let checked = 0;
  let maxScroll = 0;
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(key);
    const at = await focusPosition(page);
    if (!at) continue;
    maxScroll = Math.max(maxScroll, at.scrollY);
    if (at.inBars) {
      // Forward, focus reaching the tab bar means the page is done; backward, the header.
      if (checked > 0) break;
      continue;
    }
    if (at.empty) continue;
    expect(at.top, `${at.label} is under the header`).toBeGreaterThanOrEqual(at.headerBottom - 1);
    expect(at.bottom, `${at.label} is under the tab bar`).toBeLessThanOrEqual(at.barTop + 1);
    checked++;
  }
  return { checked, maxScroll };
};

test.describe("focus stays in view on a phone", () => {
  test.use({ viewport: PHONE });

  test("Tab and Shift+Tab through the Leaderboard never land under the header or the tab bar", async ({ page }) => {
    await page.goto("/");
    await waitForHydration(page);

    const down = await tabThroughPage(page, "Tab", 120);
    // The check only means something when the page is taller than the screen.
    expect(down.maxScroll, "the Leaderboard should scroll on a phone").toBeGreaterThan(0);
    expect(down.checked).toBeGreaterThan(10);

    const up = await tabThroughPage(page, "Shift+Tab", 120);
    expect(up.checked).toBeGreaterThan(10);
  });
});

for (const { name, viewport } of [
  { name: "desktop", viewport: LAPTOP },
  { name: "phone", viewport: PHONE },
]) {
  test.describe(`skip link, ${name}`, () => {
    test.use({ viewport });

    for (const path of ["/", "/history"]) {
      test(`the first Tab on ${path} offers Skip to content, and Enter moves past the header`, async ({ page }) => {
        await page.goto(path);
        await waitForHydration(page);

        await page.keyboard.press("Tab");
        const skip = page.getByRole("link", { name: "Skip to content" });
        await expect(skip).toBeFocused();
        await expect(skip).toBeInViewport();
        await expectFocusRing(page);

        await page.keyboard.press("Enter");
        await page.keyboard.press("Tab");
        // The next stop is inside the page, not the header's logo or nav.
        const next = page.locator(":focus");
        await expect(next).toHaveCount(1);
        expect(await next.evaluate((el) => !!el.closest("main"))).toBe(true);
        await expect(skip).not.toBeInViewport();
      });
    }
  });
}

test.describe("Leaderboard rows by keyboard", () => {
  test.use({ viewport: LAPTOP });

  test("a player's name link shows a focus ring and highlights its row", async ({ page }) => {
    await page.goto("/");
    await waitForHydration(page);
    const link = page.getByRole("table").getByRole("row").nth(1).getByRole("link").first();
    await link.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await expectFocusRing(page);
    expect(await link.evaluate((el) => getComputedStyle(el).boxShadow)).toMatch(/0px 0px 0px 2px/);
    const row = page.getByRole("table").getByRole("row").nth(1);
    const rowBg = await row.evaluate((el) => getComputedStyle(el).backgroundColor);
    const otherBg = await page.getByRole("table").getByRole("row").nth(2).evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(rowBg).not.toBe(otherBg);
  });
});
