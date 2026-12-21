import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { expectNoA11yViolations } from "../support/axe";
import { expectToast, watchToasts } from "../support/toasts";
import { ownNetwork } from "./network";
import { verificationLink } from "./email";
import { testPassword } from "../../fixtures/passwords";

// When the verification email or its link goes wrong (#379). The link returns
// to the page the account was made on, marked verify=email; Better Auth adds
// error=<code> when it's expired or broken (the redirects are in
// tests/integration/betterAuthSignUp.test.ts). Every test makes its own account.

const newAccount = (label: string) => {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return { name: `E2E ${label} ${id}`, email: `e2e-${label}-${id}@example.com`, password: testPassword() };
};
type Account = ReturnType<typeof newAccount>;

const header = (page: Page) => page.getByRole("banner");
const signInButton = (page: Page) => header(page).getByRole("button", { name: "Sign in", exact: true });
const dialog = (page: Page, name: "Sign in" | "Create account" | "Check your email" = "Sign in") => page.getByRole("dialog", { name });
const accountButton = (page: Page, account: Account) => header(page).getByRole("button", { name: account.name });

/** Fills in Create account from `path` and submits it: Check your email shows. */
async function submitSignUp(page: Page, account: Account, { path = "/" } = {}) {
  await page.goto(path);
  await signInButton(page).click();
  await dialog(page).getByRole("button", { name: "Create account", exact: true }).click();
  const form = dialog(page, "Create account");
  await form.getByLabel("Name").fill(account.name);
  await form.getByLabel("Email").fill(account.email);
  await form.getByLabel("Password", { exact: true }).fill(account.password);
  await form.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(dialog(page, "Check your email")).toContainText(account.email);
}

/** Signs in with the dialog that is already open. */
async function signInHere(page: Page, account: Account) {
  await dialog(page).getByLabel("Email").fill(account.email);
  await dialog(page).getByLabel("Password", { exact: true }).fill(account.password);
  await dialog(page).getByRole("button", { name: "Sign in", exact: true }).click();
}

test.use({ extraHTTPHeaders: async ({}, provide) => provide(ownNetwork()) });
test.beforeEach(({ page }) => watchToasts(page));

test.describe("email verification", () => {
  test("the link says Email verified once, on the page the account was made on", async ({ page, browser, baseURL }) => {
    const account = newAccount("verified");
    await submitSignUp(page, account, { path: "/players" });
    await dialog(page, "Check your email").getByRole("button", { name: "Done" }).click();

    const link = await verificationLink(account.email);
    await page.goto(link);
    await expect(page).toHaveURL(/\/players$/);
    await expect(accountButton(page, account)).toBeVisible();
    await expectToast(page, "Email verified");
    // Once: the mark is gone from the address, so a reload says nothing (the toast record starts again with each page).
    await page.reload();
    await expect(accountButton(page, account)).toBeVisible();
    expect(await page.evaluate(() => [...(window.__toasts ?? [])].filter((toast) => toast.includes("Email verified")))).toEqual([]);

    // The same link opened in another browser verifies nothing new and signs nobody in there.
    const other = await (await browser.newContext({ extraHTTPHeaders: ownNetwork(), baseURL })).newPage();
    await other.goto(link);
    await expect(other).toHaveURL(/\/players$/);
    await expect(dialog(other)).toContainText("Your email is verified. Sign in with your email and password.");
    await signInHere(other, account);
    await expect(accountButton(other, account)).toBeVisible();
    await other.context().close();
  });

  test("an expired link says so in Sign in, which sends a new link back to the same page", async ({ page }) => {
    const account = newAccount("expired");
    await submitSignUp(page, account, { path: "/players" });
    await dialog(page, "Check your email").getByRole("button", { name: "Done" }).click();

    // Where Better Auth sends an expired link (betterAuthSignUp.test.ts).
    await page.goto("/players?verify=email&error=TOKEN_EXPIRED");
    await expect(page).toHaveURL(/\/players$/);
    const signIn = dialog(page);
    await expect(signIn).toHaveAccessibleDescription("Your verification link has expired. Sign in with your email and password to get a new one.");
    await expect(signIn.getByLabel("Email")).toBeFocused();
    await expectNoA11yViolations(page, '[role="dialog"]');

    await signInHere(page, account);
    await expect(dialog(page, "Check your email")).toContainText(`We sent a new link to ${account.email}.`);
    await page.goto(await verificationLink(account.email, 2));
    await expect(page).toHaveURL(/\/players$/);
    await expect(accountButton(page, account)).toBeVisible();
    await expectToast(page, "Email verified");
  });

  test("a broken link says it doesn't work", async ({ page }) => {
    const account = newAccount("broken");
    await submitSignUp(page, account, { path: "/players" });
    const link = new URL(await verificationLink(account.email));
    link.searchParams.set("token", `${link.searchParams.get("token")}x`);

    await page.goto(link.toString());
    await expect(page).toHaveURL(/\/players$/);
    await expect(dialog(page)).toHaveAccessibleDescription("Your verification link doesn't work. Sign in with your email and password to get a new one.");
    // Nobody signed in: the header behind the open dialog is hidden from the accessibility tree, so ask the session.
    expect(await (await page.request.get("/backend/auth/session")).json()).toEqual({ user: null });
  });

  test("a link for an account that no longer exists opens Create account", async ({ page }) => {
    await page.goto("/players?verify=email&error=USER_NOT_FOUND");
    await expect(dialog(page, "Create account")).toHaveAccessibleDescription(
      "Your verification link is for an account that no longer exists. Create an account to start again.",
    );
  });

  test("Change email on Check your email returns to Create account with what was typed, to fix the address", async ({ page }) => {
    const account = newAccount("typo");
    const typo = { ...account, email: account.email.replace("@example.com", "@exmaple.com") };
    await submitSignUp(page, typo);

    await dialog(page, "Check your email").getByRole("button", { name: "Change email" }).click();
    const form = dialog(page, "Create account");
    await expect(form.getByLabel("Name")).toHaveValue(typo.name);
    await expect(form.getByLabel("Email")).toHaveValue(typo.email);
    await expect(form.getByLabel("Email")).toBeFocused();
    await expect(form.getByLabel("Password", { exact: true })).toHaveValue("");

    await form.getByLabel("Email").fill(account.email);
    await form.getByLabel("Password", { exact: true }).fill(account.password);
    await form.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(dialog(page, "Check your email")).toContainText(account.email);
  });

  test("the tab the account was made in signs in when it's shown again after the link opened elsewhere", async ({ page, context }) => {
    const account = newAccount("tab");
    await submitSignUp(page, account, { path: "/players" });

    // The link opens in another tab of the same browser, which it signs in.
    const other = await context.newPage();
    await other.goto(await verificationLink(account.email));
    await expect(accountButton(other, account)).toBeVisible();
    await other.close();

    // Still Check your email here, until the tab is shown again.
    await expect(dialog(page, "Check your email")).toBeVisible();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(accountButton(page, account)).toBeVisible();
    await expect(dialog(page, "Check your email")).toHaveCount(0);
    await expectToast(page, "Email verified");
  });

  test("signing in before verifying sends a link back to the page it was asked from, not the Leaderboard", async ({ page }) => {
    const account = newAccount("signin-link");
    await submitSignUp(page, account);
    await dialog(page, "Check your email").getByRole("button", { name: "Done" }).click();

    await page.goto("/players");
    await signInButton(page).click();
    await signInHere(page, account);
    // Signed in before verifying: Check your email, with Back to Sign in.
    const sent = dialog(page, "Check your email");
    await expect(sent).toContainText(`We sent a new link to ${account.email}.`);
    await sent.getByRole("button", { name: "Back" }).click();
    await expect(dialog(page).getByLabel("Email")).toHaveValue(account.email);

    await page.goto(await verificationLink(account.email, 2));
    await expect(page).toHaveURL(/\/players$/);
    await expect(accountButton(page, account)).toBeVisible();
  });
});
