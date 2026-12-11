import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { expectFieldError, expectFocusRing, retype, tabTo } from "./support/auth-keyboard";
import { watchToasts } from "./support/toasts";

// The access-code dialog with the keyboard only (#298), toggle off as in
// production: no click(), only keys. Nothing here stores data.

const header = (page: Page) => page.getByRole("banner");
const dialog = (page: Page) => page.getByRole("dialog", { name: "Enter access code" });
const codeField = (page: Page) => dialog(page).getByLabel("Access code");

test.beforeEach(({ page }) => watchToasts(page));

const VIEWPORTS = [
  { name: "desktop", size: { width: 1280, height: 800 } },
  { name: "phone", size: { width: 375, height: 700 } },
];

for (const { name, size } of VIEWPORTS) {
  test.describe(`access code with the keyboard (${name})`, () => {
    test.use({ viewport: size });

    test("a write gate opens it with focus in the field; a wrong code keeps focus there with the error, Escape returns to the opener", async ({ page }) => {
      await page.goto("/players");
      await expect(header(page).getByRole("button", { name: "Sign in" })).toBeVisible();
      const playerName = page.getByRole("textbox", { name: "Add a new player" });
      await tabTo(page, playerName);
      await page.keyboard.type("E2E Keyboard Gate");
      await page.keyboard.press("Enter");

      await expect(dialog(page)).toBeVisible();
      await expectFocusRing(codeField(page));
      await expect(codeField(page)).toHaveAttribute("autocomplete", "current-password");

      await page.keyboard.type("definitely-wrong");
      await page.keyboard.press("Enter");
      await expectFieldError(codeField(page), "Invalid code");

      // Typing again clears the error.
      await retype(page, "still-wrong");
      await expect(codeField(page)).not.toHaveAttribute("aria-invalid", "true");

      await page.keyboard.press("Escape");
      await expect(dialog(page)).toHaveCount(0);
      await expect(playerName).toBeFocused();
    });

    test("header Sign in: Enter submits, focus lands on Sign out, and Sign out hands focus back to Sign in", async ({ page }) => {
      await page.goto("/");
      const signIn = header(page).getByRole("button", { name: "Sign in" });
      await expect(signIn).toBeVisible();
      await tabTo(page, signIn);
      await page.keyboard.press("Enter");
      await expect(codeField(page)).toBeFocused();

      // Escape returns to the button that opened it.
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toHaveCount(0);
      await expectFocusRing(signIn);

      // An empty code says what's missing, without leaving the field.
      await page.keyboard.press("Enter");
      await expect(codeField(page)).toBeFocused();
      await page.keyboard.press("Enter");
      await expectFieldError(codeField(page), "Enter the access code");

      // Tab follows reading order: the field, Cancel, then Sign in.
      await page.keyboard.press("Tab");
      await expect(dialog(page).getByRole("button", { name: "Cancel" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(dialog(page).getByRole("button", { name: "Sign in" })).toBeFocused();
      await tabTo(page, codeField(page), { back: true });

      await page.keyboard.type(process.env.PONGHUB_SHARED_SECRET!);
      await page.keyboard.press("Enter");
      await expect(dialog(page)).toHaveCount(0);
      const signOut = header(page).getByRole("button", { name: "Sign out" });
      await expectFocusRing(signOut);

      await page.keyboard.press("Enter");
      await expectFocusRing(header(page).getByRole("button", { name: "Sign in" }));
    });

    test("Cancel from the keyboard closes the dialog and returns focus to the opener", async ({ page }) => {
      await page.goto("/");
      const signIn = header(page).getByRole("button", { name: "Sign in" });
      await expect(signIn).toBeVisible();
      await tabTo(page, signIn);
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      await expect(dialog(page).getByRole("button", { name: "Cancel" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(dialog(page)).toHaveCount(0);
      await expect(signIn).toBeFocused();
    });
  });
}
