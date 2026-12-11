import { expect, type Locator, type Page } from "@playwright/test";

// Keyboard-only helpers (#296): specs that use these never click. They move
// with Tab and Shift+Tab like a player would, and check where focus lands.

const isFocused = (target: Locator) => target.evaluate((el) => el === document.activeElement).catch(() => false);

/** Presses Tab (or Shift+Tab) until `target` has focus, failing after `max` presses. */
export const tabTo = async (page: Page, target: Locator, { back = false, max = 60 } = {}) => {
  for (let i = 0; i < max; i++) {
    if (await isFocused(target)) return;
    await page.keyboard.press(back ? "Shift+Tab" : "Tab");
  }
  await expect(target, `not reached with ${back ? "Shift+Tab" : "Tab"} in ${max} presses`).toBeFocused();
};

/** Presses Tab once and expects focus on `target`: the next stop in the tab order. */
export const tabExpect = async (page: Page, target: Locator, key: "Tab" | "Shift+Tab" = "Tab") => {
  await page.keyboard.press(key);
  await expect(target).toBeFocused();
};

/**
 * The focused element shows a focus ring: it matches :focus-visible and draws
 * an outline or a ring (a box-shadow with a spread, `0 0 0 Npx`, not just a drop shadow).
 */
export const expectFocusRing = async (page: Page) => {
  const focused = page.locator(":focus");
  await expect(focused).toHaveCount(1);
  await expect
    .poll(() =>
      focused.evaluate((el) => {
        const style = getComputedStyle(el);
        const outline = style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) > 0;
        const ring = /0px 0px 0px [1-9]/.test(style.boxShadow);
        return el.matches(":focus-visible") && (outline || ring);
      }),
    )
    .toBe(true);
};
