import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { signUpVerified } from "./email";
import { expectNoA11yViolations } from "../support/axe";
import { expectToast, watchToasts } from "../support/toasts";
import { ownNetwork } from "./network";
import { testPassword } from "../../fixtures/passwords";

// Disconnecting a sign-in method from a session signed in more than a day ago
// (#438): Better Auth would refuse it (freshAge), so the confirm asks to sign in
// again instead, signs out of this session, opens the sign-in dialog and comes
// back to Settings > Profile. The e2e server has no social sign-in set up, so an
// account here only ever has its password: the test adds a GitHub row to
// list-accounts and moves /auth/me's freshUntil a day back. Signing out and in
// again are the real thing.

const PASSWORD = testPassword();
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

test.use({ extraHTTPHeaders: async ({}, provide) => provide(ownNetwork()) });
test.beforeEach(({ page }) => watchToasts(page));

/** list-accounts answers with a GitHub sign-in next to the password, so it has a Disconnect. */
async function withGitHubRow(page: Page) {
  await page.route("**/backend/auth/list-accounts", async (route) => {
    const response = await route.fetch();
    const accounts = (await response.json()) as Record<string, unknown>[];
    const github = { id: "e2e-github-row", providerId: "github", accountId: "1", userId: accounts[0]?.userId, scopes: [] };
    await route.fulfill({ response, json: [...accounts, github] });
  });
}

/** /auth/me says the session's day ran out an hour ago. */
async function withOldSession(page: Page) {
  await page.route("**/backend/auth/me", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...body, freshUntil: new Date(Date.now() - 60 * 60 * 1000).toISOString() } });
  });
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
]) {
  test(`at ${viewport.width}px, Disconnect from an old session asks to sign in again, and signing in comes back to Profile`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize(viewport);
    const id = unique();
    const account = { name: `E2E Again ${id}`, email: `e2e-again-${id}@example.com`, password: PASSWORD };
    await signUpVerified(page.request, account, baseURL!);
    await withGitHubRow(page);
    await withOldSession(page);
    await page.goto("/settings/profile");

    const methods = page.getByRole("region", { name: "Profile" }).getByRole("list");
    const github = methods.getByRole("listitem").filter({ hasText: "GitHub" });
    await github.getByRole("button", { name: "Disconnect GitHub" }).click();
    const confirm = github.getByRole("group", { name: "Sign in again" });
    await expect(confirm).toHaveText(/You signed in more than a day ago\. Sign in again to disconnect GitHub\./);
    await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
    await expectNoA11yViolations(page);

    await page.unroute("**/backend/auth/me");
    await confirm.getByRole("button", { name: "Sign in again" }).click();
    const dialog = page.getByRole("dialog", { name: "Sign in" });
    await expect(dialog).toContainText("Sign in again to continue. You'll come back to this page.");
    await expectNoA11yViolations(page);
    await dialog.getByLabel("Email").fill(account.email);
    await dialog.getByLabel("Password", { exact: true }).fill(account.password);
    await dialog.getByRole("button", { name: "Sign in", exact: true }).click();

    await expectToast(page, "Signed in");
    await expect(page).toHaveURL(/\/settings\/profile$/);
    // A session from just now: Disconnect asks the usual question.
    await github.getByRole("button", { name: "Disconnect GitHub" }).click();
    await expect(github.getByRole("group", { name: "Disconnect" })).toHaveText(/Disconnect GitHub\? You'll sign in with your password\./);
  });
}
