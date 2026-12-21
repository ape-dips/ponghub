import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { expectFieldError, expectFocusRing, retype, tabTo } from "../support/auth-keyboard";
import { watchToasts } from "../support/toasts";
import { ownNetwork } from "./network";
import { createVerified, verificationLink } from "./email";
import { testPassword } from "../../fixtures/passwords";

// Sign in, create an account, the account menu and joining a league with the
// keyboard only (#298), toggle on: no click(), only keys. Each test makes its
// own account, so they run in parallel. Since #355 a new account verifies its
// email first: the tests open the link from the email (email.ts).

const PASSWORD = testPassword();

const newAccount = (label: string) => {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return { name: `E2E Kbd ${label} ${id}`, email: `e2e-kbd-${label}-${id}@example.com`, password: PASSWORD };
};
type Account = ReturnType<typeof newAccount>;

const header = (page: Page) => page.getByRole("banner");
const signInButton = (page: Page) => header(page).getByRole("button", { name: "Sign in", exact: true });
const dialog = (page: Page, name: "Sign in" | "Create account" | "Check your email" = "Sign in") => page.getByRole("dialog", { name });
const doneButton = (page: Page) => dialog(page, "Check your email").getByRole("button", { name: "Done" });
const accountButton = (page: Page, account: Account) => header(page).getByRole("button", { name: account.name });

async function openSignInFromHeader(page: Page) {
  await expect(signInButton(page)).toBeVisible();
  await tabTo(page, signInButton(page));
  await page.keyboard.press("Enter");
  await expect(dialog(page).getByLabel("Email")).toBeFocused();
}

async function signUpWithKeyboard(page: Page, account: Account) {
  await page.goto("/");
  await openSignInFromHeader(page);
  await tabTo(page, dialog(page).getByRole("button", { name: "Create account", exact: true }));
  await page.keyboard.press("Enter");
  const form = dialog(page, "Create account");
  await expect(form.getByLabel("Name")).toBeFocused();
  await page.keyboard.type(account.name);
  await page.keyboard.press("Tab");
  await page.keyboard.type(account.email);
  await page.keyboard.press("Tab");
  await page.keyboard.type(account.password);
  await page.keyboard.press("Enter");
  await expectFocusRing(doneButton(page));
  await page.keyboard.press("Enter");
  await expect(form).toHaveCount(0);
  await page.goto(await verificationLink(account.email));
  await tabTo(page, accountButton(page, account));
}

test.use({ extraHTTPHeaders: async ({}, provide) => provide(ownNetwork()) });
test.beforeEach(({ page }) => watchToasts(page));

test.describe("sign-in dialog with the keyboard", () => {
  test("tabs switch with the arrow keys, the panel is no tab stop, and Escape returns to Sign in", async ({ page }) => {
    await page.goto("/");
    await openSignInFromHeader(page);
    const accountTab = dialog(page).getByRole("tab", { name: "Account" });
    const codeTab = dialog(page).getByRole("tab", { name: "Access code" });

    await page.keyboard.press("Shift+Tab");
    await expectFocusRing(accountTab);
    await page.keyboard.press("ArrowRight");
    await expect(codeTab).toBeFocused();
    await expect(codeTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Tab");
    await expect(dialog(page).getByRole("textbox", { name: "Access code" })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("ArrowLeft");
    await expect(accountTab).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Tab");
    await expect(dialog(page).getByLabel("Email")).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expectFocusRing(signInButton(page));
  });

  test("sign in: a wrong password focuses the password with the reason, Enter signs in and focus lands on the account menu", async ({ page, baseURL }) => {
    const account = newAccount("signin");
    await createVerified(page, account, baseURL!);
    await page.goto("/");
    await openSignInFromHeader(page);
    await expect(dialog(page).getByLabel("Email")).toHaveAttribute("autocomplete", "email");
    await page.keyboard.type(account.email);
    await page.keyboard.press("Tab");
    const password = dialog(page).getByLabel("Password", { exact: true });
    await expect(password).toHaveAttribute("autocomplete", "current-password");
    await page.keyboard.type(testPassword());
    await page.keyboard.press("Enter");
    await expectFieldError(password, "Wrong email or password");

    await retype(page, account.password);
    await page.keyboard.press("Enter");
    await expect(dialog(page)).toHaveCount(0);
    await expectFocusRing(accountButton(page, account));
  });

  test("create account: a short password and a wrong invite code each focus their field; then it asks to verify the email", async ({ page }) => {
    const account = newAccount("create");
    await page.goto("/");
    await openSignInFromHeader(page);
    await tabTo(page, dialog(page).getByRole("button", { name: "Create account", exact: true }));
    await page.keyboard.press("Enter");
    const form = dialog(page, "Create account");
    const name = form.getByLabel("Name");
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute("autocomplete", "name");

    await page.keyboard.type(account.name);
    await page.keyboard.press("Tab");
    await page.keyboard.type(account.email);
    await page.keyboard.press("Tab");
    const password = form.getByLabel("Password", { exact: true });
    await expect(password).toHaveAttribute("autocomplete", "new-password");
    await page.keyboard.type("short");
    // Show password sits between the password and the invite code.
    await page.keyboard.press("Tab");
    await expect(form.getByRole("button", { name: "Show password" })).toBeFocused();
    await page.keyboard.press("Tab");
    const invite = form.getByLabel("Invite code");
    await expect(invite).toBeFocused();
    await page.keyboard.type("not-a-real-invite");
    await page.keyboard.press("Enter");
    await expectFieldError(password, "at least 8 characters");

    await retype(page, account.password);
    await page.keyboard.press("Enter");
    await expectFieldError(invite, "Wrong invite code");

    // The invite code is optional: clear it and Enter creates the account.
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Enter");
    await expect(form).toHaveCount(0);
    await expect(dialog(page, "Check your email")).toContainText(account.email);
    await expectFocusRing(doneButton(page));
    await page.keyboard.press("Enter");
    await expect(dialog(page, "Check your email")).toHaveCount(0);
    await expectFocusRing(signInButton(page));
  });

  test("create account with a league's invite code joins that league", async ({ page }) => {
    const account = newAccount("join");
    await page.goto("/");
    await openSignInFromHeader(page);
    await tabTo(page, dialog(page).getByRole("button", { name: "Create account", exact: true }));
    await page.keyboard.press("Enter");
    await page.keyboard.type(account.name);
    await page.keyboard.press("Tab");
    await page.keyboard.type(account.email);
    await page.keyboard.press("Tab");
    await page.keyboard.type(account.password);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    // Until the legacy league rotates its invite code, the shared access code is it.
    await page.keyboard.type(process.env.PONGHUB_SHARED_SECRET!);
    await page.keyboard.press("Enter");
    await expectFocusRing(doneButton(page));
    await page.keyboard.press("Enter");
    await page.goto(await verificationLink(account.email));
    await expect(accountButton(page, account)).toBeVisible();

    const session = await page.evaluate(async () => (await fetch("/backend/auth/session")).json());
    expect(session.user.memberships).toEqual([expect.objectContaining({ leagueId: "legacy", role: "member" })]);
  });

  test("a taken email gets the same Check your email as a new one, with focus on Done", async ({ page, baseURL }) => {
    const account = newAccount("taken");
    await createVerified(page, account, baseURL!);
    await page.goto("/");
    await openSignInFromHeader(page);
    await tabTo(page, dialog(page).getByRole("button", { name: "Create account", exact: true }));
    await page.keyboard.press("Enter");
    await page.keyboard.type("Someone Else");
    await page.keyboard.press("Tab");
    await page.keyboard.type(account.email);
    await page.keyboard.press("Tab");
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press("Enter");
    await expect(dialog(page, "Check your email")).toContainText(account.email);
    await expectFocusRing(doneButton(page));
  });

  test("Have an account? Sign in moves focus to Email", async ({ page }) => {
    await page.goto("/");
    await openSignInFromHeader(page);
    await tabTo(page, dialog(page).getByRole("button", { name: "Create account", exact: true }));
    await page.keyboard.press("Enter");
    await expect(dialog(page, "Create account").getByLabel("Name")).toBeFocused();
    await tabTo(page, dialog(page, "Create account").getByRole("button", { name: "Sign in", exact: true }).last());
    await page.keyboard.press("Enter");
    await expect(dialog(page).getByLabel("Email")).toBeFocused();
    await expect(dialog(page).getByLabel("Name")).toHaveCount(0);
  });

  test("a write gate opens on the access code with focus in it; a wrong code keeps focus, Enter with the right one returns to the form", async ({ page }) => {
    await page.goto("/players");
    await expect(signInButton(page)).toBeVisible();
    const playerName = page.getByRole("textbox", { name: "Add a new player" });
    await tabTo(page, playerName);
    await page.keyboard.type("E2E Accounts Kbd Gate");
    await page.keyboard.press("Enter");

    const code = dialog(page).getByRole("textbox", { name: "Access code" });
    await expectFocusRing(code);
    await page.keyboard.type("definitely-wrong");
    await page.keyboard.press("Enter");
    await expectFieldError(code, "Invalid code");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(playerName).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(code).toBeFocused();
    await page.keyboard.type(process.env.PONGHUB_SHARED_SECRET!);
    await page.keyboard.press("Enter");
    await expect(dialog(page)).toHaveCount(0);
    await expect(playerName).toBeFocused();
  });
});

test.describe("account menu with the keyboard", () => {
  test.describe("desktop dropdown", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("Enter opens it, arrows move with a focus ring, Escape returns, Sign out hands focus to Sign in", async ({ page }) => {
      const account = newAccount("menu");
      await signUpWithKeyboard(page, account);

      await page.keyboard.press("Enter");
      const menu = page.getByRole("menu");
      await expect(menu).toBeVisible();
      await expectFocusRing(menu.getByRole("menuitem", { name: "Settings" }));
      await page.keyboard.press("ArrowDown");
      await expectFocusRing(menu.getByRole("menuitem", { name: "Enter access code" }));
      await page.keyboard.press("ArrowDown");
      await expectFocusRing(menu.getByRole("menuitem", { name: "Sign out", exact: true }));
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(accountButton(page, account)).toBeFocused();

      // Wait for each step: a key pressed before the menu has focused its first item can be lost.
      await page.keyboard.press("Enter");
      await expect(page.getByRole("menuitem", { name: "Settings" })).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("menuitem", { name: "Enter access code" })).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("menuitem", { name: "Sign out", exact: true })).toBeFocused();
      await page.keyboard.press("Enter");
      await expectFocusRing(signInButton(page));
    });
  });

  test.describe("phone sheet", () => {
    test.use({ viewport: { width: 375, height: 700 } });

    test("Enter opens it, Tab reaches Sign out, Escape returns, Sign out hands focus to Sign in", async ({ page }) => {
      const account = newAccount("sheet");
      await signUpWithKeyboard(page, account);

      await page.keyboard.press("Enter");
      const sheet = page.getByRole("dialog", { name: "Account" });
      await expectFocusRing(sheet.getByRole("button", { name: "Enter access code" }));
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      await expect(accountButton(page, account)).toBeFocused();

      await page.keyboard.press("Enter");
      await tabTo(page, sheet.getByRole("button", { name: "Sign out", exact: true }));
      await expectFocusRing(sheet.getByRole("button", { name: "Sign out", exact: true }));
      await page.keyboard.press("Enter");
      await expectFocusRing(signInButton(page));
    });

    test("the stacked buttons tab in reading order, top to bottom", async ({ page }) => {
      await page.goto("/");
      await openSignInFromHeader(page);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      // Show password (#391) sits inside the password field, after it.
      await expect(dialog(page).getByRole("button", { name: "Show password" })).toBeFocused();
      await page.keyboard.press("Tab");
      // Forgot password? (#357) sits under the password field, before the buttons.
      await expect(dialog(page).getByRole("button", { name: "Forgot password?" })).toBeFocused();
      await page.keyboard.press("Tab");
      const cancel = dialog(page).getByRole("button", { name: "Cancel" });
      const submit = dialog(page).getByRole("button", { name: "Sign in", exact: true });
      await expect(cancel).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(submit).toBeFocused();
      const [cancelBox, submitBox] = [await cancel.boundingBox(), await submit.boundingBox()];
      expect(cancelBox!.y).toBeLessThan(submitBox!.y);
    });
  });
});
