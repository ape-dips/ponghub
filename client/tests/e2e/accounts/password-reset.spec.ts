import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { expectNoA11yViolations } from "../support/axe";
import { watchToasts } from "../support/toasts";
import { ownNetwork } from "./network";
import { createVerified, resetLink } from "./email";
import { testPassword } from "../../fixtures/passwords";

// A forgotten password (#357): Forgot password in the sign-in dialog emails a
// link, the link opens /reset-password, and the new password signs the user out
// on every device. An expired or used link says so and sends a new one. Better
// Auth's endpoints are covered in tests/integration/betterAuthPasswordReset.test.ts.

const NEW_PASSWORD = testPassword();

const newAccount = (label: string) => {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return { name: `E2E ${label} ${id}`, email: `e2e-${label}-${id}@example.com`, password: testPassword() };
};

const header = (page: Page) => page.getByRole("banner");
const signInButton = (page: Page) => header(page).getByRole("button", { name: "Sign in", exact: true });
const main = (page: Page) => page.getByRole("main");

test.use({ extraHTTPHeaders: async ({}, provide) => provide(ownNetwork()) });
test.beforeEach(({ page }) => watchToasts(page));

test.describe("password reset", () => {
  test("Forgot password emails a link; the new password signs out every device and then signs in", async ({ page, browser, baseURL }) => {
    const account = newAccount("reset");
    await createVerified(page, account, baseURL!);
    // Another device, signed in with the old password.
    const phone = await browser.newContext({ extraHTTPHeaders: ownNetwork(), baseURL });
    expect((await phone.request.post("/backend/auth/sign-in/email", { data: account, headers: { Origin: baseURL! } })).status()).toBe(200);

    await page.goto("/");
    await signInButton(page).click();
    const signIn = page.getByRole("dialog", { name: "Sign in" });
    await signIn.getByLabel("Email").fill(account.email);
    await signIn.getByRole("button", { name: "Forgot password?" }).click();

    const forgot = page.getByRole("dialog", { name: "Reset password" });
    // The email typed into Sign in carries over, and focus is on it.
    await expect(forgot.getByLabel("Email")).toHaveValue(account.email);
    await expect(forgot.getByLabel("Email")).toBeFocused();
    await expectNoA11yViolations(page, '[role="dialog"]');
    await forgot.getByRole("button", { name: "Send link" }).click();

    const sent = page.getByRole("dialog", { name: "Check your email" });
    await expect(sent).toContainText(`If ${account.email} has a PongHub account, a link to choose a new password is on its way.`);
    await expect(sent.getByRole("button", { name: "Done" })).toBeFocused();
    // Back returns to the form with the address, to fix it or send another link.
    await sent.getByRole("button", { name: "Back" }).click();
    await expect(forgot.getByLabel("Email")).toHaveValue(account.email);
    await expect(forgot.getByLabel("Email")).toBeFocused();
    await forgot.getByRole("button", { name: "Send link" }).click();
    await sent.getByRole("button", { name: "Done" }).click();
    await expect(sent).toBeHidden();

    await page.goto(await resetLink(account.email, 2));
    await expect(page).toHaveURL(/\/reset-password\?token=/);
    await expect(page).toHaveTitle("Reset Password | PongHub");
    await expect(page.getByRole("heading", { level: 1, name: "Reset Password" })).toBeVisible();
    await expectNoA11yViolations(page);

    const password = main(page).getByLabel("New password", { exact: true });
    await password.fill("short");
    await main(page).getByRole("button", { name: "Save password" }).click();
    await expect(main(page).getByRole("alert")).toHaveText("Passwords need at least 8 characters");
    await expect(password).toBeFocused();

    await password.fill(NEW_PASSWORD);
    await main(page).getByRole("button", { name: "Save password" }).click();
    await expect(main(page).getByRole("heading", { level: 2, name: "Password changed" })).toBeVisible();
    await expect(main(page)).toContainText("You are signed out on every device.");
    const session = await phone.request.get("/backend/auth/session");
    expect(((await session.json()) as { user: unknown }).user).toBeNull();
    await phone.close();

    await main(page).getByRole("button", { name: "Sign in" }).click();
    const again = page.getByRole("dialog", { name: "Sign in" });
    await again.getByLabel("Email").fill(account.email);
    await again.getByLabel("Password", { exact: true }).fill(NEW_PASSWORD);
    await again.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(header(page).getByRole("button", { name: account.name })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test("a used link says so and sends a new one from the page", async ({ page, baseURL }) => {
    const account = newAccount("used");
    await createVerified(page, account, baseURL!);
    const asked = await page.request.post("/backend/auth/request-password-reset", {
      data: { email: account.email, redirectTo: "/reset-password" },
      headers: { Origin: baseURL! },
    });
    expect(asked.status()).toBe(200);
    const link = await resetLink(account.email);
    const token = /reset-password\/([\w-]+)/.exec(link)![1];
    const reset = await page.request.post("/backend/auth/reset-password", { data: { token, newPassword: NEW_PASSWORD }, headers: { Origin: baseURL! } });
    expect(reset.status()).toBe(200);

    await page.goto(link);
    await expect(page).toHaveURL(/\/reset-password\?error=INVALID_TOKEN/);
    await expect(main(page).getByRole("heading", { level: 2, name: "This link no longer works" })).toBeVisible();
    await expect(main(page)).toContainText("It has expired or was already used. Send yourself a new one.");
    await expectNoA11yViolations(page);

    await main(page).getByLabel("Email").fill(account.email);
    await main(page).getByRole("button", { name: "Send link" }).click();
    await expect(main(page).getByRole("heading", { level: 2, name: "Check your email" })).toBeFocused();
    await expect(main(page)).toContainText(`If ${account.email} has a PongHub account, a link to choose a new password is on its way.`);
    expect(await resetLink(account.email, 2)).not.toBe(link);
  });
});
