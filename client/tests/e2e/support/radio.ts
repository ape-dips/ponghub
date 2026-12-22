import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Presses an arrow key in a Radix radio group, the way a person does. Radix moves focus a tick
 * after keydown and checks the radio only if the arrow is still held then; `keyboard.press`
 * lets go at once, so the choice would never move. Hold the key until focus arrives.
 */
export const arrow = async (page: Page, key: "ArrowLeft" | "ArrowRight", next: Locator) => {
  await page.keyboard.down(key);
  await expect(next).toBeFocused();
  await page.keyboard.up(key);
};
