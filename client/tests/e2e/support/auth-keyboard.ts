import { expect, type Locator, type Page } from "@playwright/test";

// Keyboard-only helpers for the sign-in flows (#298): no click(), only keys.

/** Presses Tab (or Shift+Tab) until `target` has focus, failing after `max` presses. */
export async function tabTo(page: Page, target: Locator, { max = 40, back = false } = {}) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(back ? "Shift+Tab" : "Tab");
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
  }
  throw new Error(`Tab never reached ${target}`);
}

/**
 * The focused element shows the theme's focus ring: a box-shadow or outline in
 * the `ring` colour. A background tint alone doesn't count.
 */
export async function expectFocusRing(target: Locator) {
  await expect(target).toBeFocused();
  const { ring, shadow, outline } = await target.evaluate((el) => {
    const probe = document.createElement("div");
    probe.style.color = "var(--ring)";
    document.body.append(probe);
    const ring = getComputedStyle(probe).color;
    probe.remove();
    const style = getComputedStyle(el);
    const outline = style.outlineStyle !== "none" && style.outlineWidth !== "0px" ? style.outlineColor : "";
    return { ring, shadow: style.boxShadow, outline };
  });
  expect(shadow.includes(ring) || outline === ring, `focus ring (${ring}) on ${target}: shadow "${shadow}", outline "${outline}"`).toBe(true);
}

/** The field is marked invalid, has focus, and its error is announced (role=alert) and linked to it. */
export async function expectFieldError(field: Locator, message: string) {
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription(new RegExp(message));
  const page = field.page();
  await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
}

/** Replaces a field's text from the keyboard. */
export async function retype(page: Page, text: string) {
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(text);
}
