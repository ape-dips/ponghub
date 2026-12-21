import type { Locator, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { expectNoA11yViolations } from "../support/axe";
import { watchToasts } from "../support/toasts";
import { testPassword } from "../../fixtures/passwords";
import { ownNetwork } from "./network";
import { createVerified, resetLink, signUpVerified } from "./email";

// Show password (#391): every password field of the account forms has a button
// inside it that shows what was typed (components/auth/Field.tsx, one control for
// all of them).

const newAccount = (label: string) => {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return { name: `E2E ${label} ${id}`, email: `e2e-${label}-${id}@example.com`, password: testPassword() };
};

const dialog = (page: Page, name: "Sign in" | "Create account" = "Sign in") => page.getByRole("dialog", { name });
const toggleOf = (scope: Locator, name = "Show password") => scope.getByRole("button", { name });

async function openSignIn(page: Page) {
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(dialog(page)).toBeVisible();
}

const caretOf = (input: Locator) => input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]);

test.use({ extraHTTPHeaders: async ({}, provide) => provide(ownNetwork()) });
test.beforeEach(({ page }) => watchToasts(page));

test.describe("show password", () => {
  test("the button shows and hides the password, keeps focus in the field and the caret in place", async ({ page }) => {
    const secret = testPassword();
    await openSignIn(page);
    const form = dialog(page);
    const password = form.getByLabel("Password", { exact: true });
    const toggle = toggleOf(form);

    await expect(password).toHaveAttribute("type", "password");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await password.fill(secret);
    await password.press("Home");
    await password.press("ArrowRight");
    await password.press("ArrowRight");

    await toggle.click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(password).toHaveValue(secret);
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    // Clicking keeps you typing, where you were.
    await expect(password).toBeFocused();
    await expect.poll(() => caretOf(password)).toEqual([2, 2]);
    await page.keyboard.type("X");
    await expect(password).toHaveValue(`${secret.slice(0, 2)}X${secret.slice(2)}`);

    await expectNoA11yViolations(page, '[role="dialog"]');
    await toggle.click();
    await expect(password).toHaveAttribute("type", "password");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(password).toBeFocused();
    await expect.poll(() => caretOf(password)).toEqual([3, 3]);
    // Password managers still know what the field is.
    await expect(password).toHaveAttribute("autocomplete", "current-password");
  });

  test("the keyboard: Tab reaches the button after the field, Space and Enter toggle it, and focus stays on it", async ({ page }) => {
    await openSignIn(page);
    const form = dialog(page);
    const password = form.getByLabel("Password", { exact: true });
    const toggle = toggleOf(form);

    await password.fill(testPassword());
    await password.press("Tab");
    await expect(toggle).toBeFocused();
    await page.keyboard.press("Space");
    await expect(password).toHaveAttribute("type", "text");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(toggle).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(password).toHaveAttribute("type", "password");
    await expect(toggle).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(form.getByRole("button", { name: "Forgot password?" })).toBeFocused();
  });

  test("a submit hides the password again, also when the form stays open on an error", async ({ page, baseURL }) => {
    const account = newAccount("hide");
    await createVerified(page, account, baseURL!);
    await openSignIn(page);
    const form = dialog(page);
    const password = form.getByLabel("Password", { exact: true });
    await form.getByLabel("Email").fill(account.email);
    await password.fill(testPassword());
    await toggleOf(form).click();
    await expect(password).toHaveAttribute("type", "text");

    await password.press("Enter");
    await expect(form.getByRole("alert")).toHaveText("Wrong email or password");
    await expect(password).toHaveAttribute("type", "password");
    await expect(toggleOf(form)).toHaveAttribute("aria-pressed", "false");
  });

  test("Create account: the toggle is on its password field", async ({ page }) => {
    await openSignIn(page);
    await dialog(page).getByRole("button", { name: "Create account", exact: true }).click();
    const form = dialog(page, "Create account");
    const password = form.getByLabel("Password", { exact: true });
    await password.fill("hunter2hunter2");
    await toggleOf(form).click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(password).toHaveAttribute("autocomplete", "new-password");
    await expect(password).toHaveAccessibleDescription("At least 8 characters");
    await expectNoA11yViolations(page, '[role="dialog"]');
  });

  test("Change password: Current and New password each have their own toggle", async ({ page, baseURL }) => {
    const account = newAccount("change");
    await signUpVerified(page.request, account, baseURL!);
    await page.goto("/settings/privacy");
    await page.getByRole("region", { name: "Privacy" }).getByRole("button", { name: "Change password" }).click();
    const form = page.getByRole("form", { name: "Change password" });
    const current = form.getByLabel("Current password", { exact: true });
    const next = form.getByLabel("New password", { exact: true });

    await current.fill(account.password);
    await next.fill(testPassword());
    await toggleOf(form, "Show new password").click();
    await expect(next).toHaveAttribute("type", "text");
    await expect(current).toHaveAttribute("type", "password");
    await toggleOf(form, "Show current password").click();
    await expect(current).toHaveAttribute("type", "text");
    await expect(current).toHaveValue(account.password);
    await expectNoA11yViolations(page);
  });

  test("the reset page's New password has the toggle too", async ({ page, baseURL }) => {
    const account = newAccount("reset");
    await createVerified(page, account, baseURL!);
    const asked = await page.request.post("/backend/auth/request-password-reset", {
      data: { email: account.email, redirectTo: "/reset-password" },
      headers: { Origin: baseURL! },
    });
    expect(asked.status()).toBe(200);
    await page.goto(await resetLink(account.email));
    const main = page.getByRole("main");
    const password = main.getByLabel("New password", { exact: true });
    await password.fill("a-new-password");
    await toggleOf(main, "Show new password").click();
    await expect(password).toHaveAttribute("type", "text");
    await expectNoA11yViolations(page);
  });

  test("on a phone the button is a 44px tap target", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openSignIn(page);
    const box = await toggleOf(dialog(page)).boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });
});
