import type { Browser, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { expectNoA11yViolations } from "../support/axe";
import { expectToast, watchToasts } from "../support/toasts";
import { E2E_LEAKED_PASSWORD } from "../../../scripts/fake-pwned-passwords.mjs";
import { testPassword } from "../../fixtures/passwords";
import { resetLink, signUpVerified } from "./email";
import { ownNetwork } from "./network";

// Settings > Privacy (#358): change your password, which signs you out on every
// other device, and sign out everywhere. A leaked password is refused with our
// copy: the e2e server asks a fake Have I Been Pwned (scripts/fake-pwned-passwords.mjs).
// Better Auth's endpoints are covered in tests/integration/betterAuthChangePassword.test.ts
// and betterAuthLeakedPasswords.test.ts.

const PASSWORD = testPassword();
const NEW_PASSWORD = testPassword();

const newAccount = (label: string) => {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return { name: `E2E ${label} ${id}`, email: `e2e-${label}-${id}@example.com`, password: PASSWORD };
};
type Account = ReturnType<typeof newAccount>;

const privacy = (page: Page) => page.getByRole("region", { name: "Privacy" });

/** Another device signed in as `account`: a browser context of its own. */
async function otherDevice(browser: Browser, account: Account, baseURL: string) {
  const context = await browser.newContext({ extraHTTPHeaders: ownNetwork(), baseURL });
  const signIn = await context.request.post("/backend/auth/sign-in/email", { data: account, headers: { Origin: baseURL } });
  expect(signIn.status()).toBe(200);
  return context;
}

const sessionOf = async (context: { request: Page["request"] }) =>
  (await (await context.request.get("/backend/auth/get-session")).json()) as { user: { email: string } } | null;

test.use({ extraHTTPHeaders: async ({}, provide) => provide(ownNetwork()) });
test.beforeEach(({ page }) => watchToasts(page));

test.describe("privacy", () => {
  test("Change password refuses a wrong or leaked password, then signs out every other device", async ({ page, browser, baseURL }) => {
    const account = newAccount("change");
    await signUpVerified(page.request, account, baseURL!);
    const phone = await otherDevice(browser, account, baseURL!);

    await page.goto("/settings/privacy");
    const open = privacy(page).getByRole("button", { name: "Change password" });
    await open.click();
    const form = page.getByRole("form", { name: "Change password" });
    const current = form.getByLabel("Current password", { exact: true });
    const next = form.getByLabel("New password", { exact: true });
    await expect(current).toBeFocused();
    await expectNoA11yViolations(page);

    // No current password: asked for before anything is sent.
    await next.fill(NEW_PASSWORD);
    await form.getByRole("button", { name: "Save password" }).click();
    await expect(current).toHaveAccessibleDescription("Enter your current password");
    await expect(current).toBeFocused();

    // A wrong current password: the reason under it, and focus back on it.
    await current.fill(testPassword());
    await form.getByRole("button", { name: "Save password" }).click();
    await expect(current).toHaveAccessibleDescription("Wrong password");
    await expect(current).toBeFocused();

    // A leaked new password: our copy under the new password.
    await current.fill(account.password);
    await next.fill(E2E_LEAKED_PASSWORD);
    await form.getByRole("button", { name: "Save password" }).click();
    await expect(next).toHaveAccessibleDescription("At least 8 characters This password is in a known data breach. Choose a different one.");
    await expect(next).toBeFocused();

    await next.fill(NEW_PASSWORD);
    await form.getByRole("button", { name: "Save password" }).click();
    await expect(privacy(page).getByRole("status").filter({ hasText: "Password changed" })).toHaveText("Password changed");
    await expect(form).toBeHidden();
    await expect(open).toBeFocused();

    expect(await sessionOf(phone)).toBeNull();
    await phone.close();
    // This browser stays signed in, and the new password is the one that works.
    await page.reload();
    await expect(privacy(page)).toBeVisible();
    expect((await sessionOf(page))?.user.email).toBe(account.email);
    const laptop = await otherDevice(browser, { ...account, password: NEW_PASSWORD }, baseURL!);
    await laptop.close();
  });

  test("Forgot it? sends a reset link to the signed-in address and says so", async ({ page, baseURL }) => {
    const account = newAccount("forgot");
    await signUpVerified(page.request, account, baseURL!);
    await page.goto("/settings/privacy");
    await privacy(page).getByRole("button", { name: "Change password" }).click();
    const form = page.getByRole("form", { name: "Change password" });
    const forgot = form.getByRole("button", { name: "Forgot it? Send a reset link" });

    // Tab order: Current password, its Show button, then the link.
    await expect(form.getByLabel("Current password", { exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(forgot).toBeFocused();
    await expectNoA11yViolations(page);

    await page.keyboard.press("Enter");
    const status = form.getByRole("status");
    await expect(status).toContainText(`If ${account.email} has a PongHub account, a link to choose a new password is on its way.`);
    await expect(form.getByRole("button", { name: "Send another reset link" })).toBeFocused();
    // It went to this account's own address, and the link opens the reset page.
    await page.goto(await resetLink(account.email));
    await expect(page).toHaveURL(/\/reset-password\?token=/);
  });

  test("Cancel and Escape close the form and return focus to Change password", async ({ page, baseURL }) => {
    await signUpVerified(page.request, newAccount("cancel"), baseURL!);
    await page.goto("/settings/privacy");
    const open = privacy(page).getByRole("button", { name: "Change password" });
    const form = page.getByRole("form", { name: "Change password" });

    await open.click();
    await form.getByRole("button", { name: "Cancel" }).click();
    await expect(form).toBeHidden();
    await expect(open).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(form.getByLabel("Current password", { exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(form).toBeHidden();
    await expect(open).toBeFocused();
  });

  test("Sign out everywhere ends this session and the other devices'", async ({ page, browser, baseURL }) => {
    const account = newAccount("everywhere");
    await signUpVerified(page.request, account, baseURL!);
    const phone = await otherDevice(browser, account, baseURL!);

    await page.goto("/settings/privacy");
    await privacy(page).getByRole("button", { name: "Sign out everywhere" }).click();
    await expectToast(page, "Signed out on every device");
    expect(await sessionOf(page)).toBeNull();

    expect(await sessionOf(phone)).toBeNull();
    await phone.close();
  });
});
