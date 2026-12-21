import type { Browser, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { expectNoA11yViolations } from "../support/axe";
import { expectToast, watchToasts } from "../support/toasts";
import { ownNetwork } from "./network";
import { verificationLink } from "./email";
import { testPassword } from "../../fixtures/passwords";

// The account UI (#267), with the `accounts` toggle on: playwright.accounts.config.ts
// runs this folder against its own toggle-on build and Redis namespace. Every test
// signs up its own account, so tests don't share state and can run in parallel.
// Since #355 the dialog signs up and in with Better Auth: a new account verifies
// its email first, and the link in it signs the user in.

const PASSWORD = testPassword();

const newAccount = (label: string) => {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return { name: `E2E ${label} ${id}`, email: `e2e-${label}-${id}@example.com`, password: PASSWORD };
};
type Account = ReturnType<typeof newAccount>;

const header = (page: Page) => page.getByRole("banner");
const signInButton = (page: Page) => header(page).getByRole("button", { name: "Sign in", exact: true });
const dialog = (page: Page, name: "Sign in" | "Create account" | "Check your email" = "Sign in") => page.getByRole("dialog", { name });
const accountButton = (page: Page, account: Account) => header(page).getByRole("button", { name: account.name });

async function openSignIn(page: Page, path = "/") {
  await page.goto(path);
  await signInButton(page).click();
  await expect(dialog(page)).toBeVisible();
}

/** Fills in Create account and submits it, from `path`. */
async function submitSignUp(page: Page, account: Account, { path = "/", inviteCode = "" } = {}) {
  await openSignIn(page, path);
  await dialog(page).getByRole("button", { name: "Create account", exact: true }).click();
  const form = dialog(page, "Create account");
  await form.getByLabel("Name").fill(account.name);
  await form.getByLabel("Email").fill(account.email);
  await form.getByLabel("Password", { exact: true }).fill(account.password);
  if (inviteCode) await form.getByLabel("Invite code").fill(inviteCode);
  await form.getByRole("button", { name: "Create account", exact: true }).click();
}

/** Creates the account in the dialog and opens the link from the email, which signs in. */
async function signUp(page: Page, account: Account) {
  await submitSignUp(page, account);
  await expect(dialog(page, "Check your email")).toContainText(account.email);
  await page.goto(await verificationLink(account.email));
  await expect(accountButton(page, account)).toBeVisible();
}

async function signIn(page: Page, account: Account, password = account.password) {
  await openSignIn(page);
  await dialog(page).getByLabel("Email").fill(account.email);
  await dialog(page).getByLabel("Password", { exact: true }).fill(password);
  await dialog(page).getByRole("button", { name: "Sign in", exact: true }).click();
}

async function openAccountMenu(page: Page, account: Account) {
  await accountButton(page, account).click();
  await expect(page.getByRole("menu")).toBeVisible();
}

const freshPage = async (browser: Browser) => {
  const page = await (await browser.newContext({ extraHTTPHeaders: ownNetwork() })).newPage();
  await watchToasts(page);
  return page;
};

test.use({ extraHTTPHeaders: async ({}, provide) => provide(ownNetwork()) });
test.beforeEach(({ page }) => watchToasts(page));

test.describe("accounts", () => {
  test("create account asks to verify the email; the link signs in on the same page, survives a reload, and Sign out ends it", async ({ page }) => {
    const account = newAccount("signup");
    await submitSignUp(page, account, { path: "/players" });
    const sent = dialog(page, "Check your email");
    await expect(sent).toContainText(`We sent a link to ${account.email}.`);
    // Focus moves to Done, which carries the message: the dialog was already open, so it isn't read out again.
    const again = "No email? Sign in with this email and password to get a new link.";
    await expect(sent).toContainText(again);
    await expect(sent.getByRole("button", { name: "Done" })).toBeFocused();
    await expect(sent.getByRole("button", { name: "Done" })).toHaveAccessibleDescription(
      `We sent a link to ${account.email}. Open it to verify your email and sign in. ${again}`,
    );
    await sent.getByRole("button", { name: "Done" }).click();
    await expect(sent).toHaveCount(0);
    await expect(signInButton(page)).toBeVisible();

    await page.goto(await verificationLink(account.email));
    await expect(page).toHaveURL(/\/players$/);
    await expect(accountButton(page, account)).toBeVisible();
    // Nothing in localStorage: the session is an HttpOnly cookie.
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);

    await page.reload();
    await expect(accountButton(page, account)).toBeVisible();

    await openAccountMenu(page, account);
    await expect(page.getByRole("menu")).toContainText(account.email);
    await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
    await expectToast(page, "Signed out");
    await expect(signInButton(page)).toBeVisible();
    await page.reload();
    await expect(signInButton(page)).toBeVisible();
  });

  test("signing in before verifying says so and sends a new link, which signs in", async ({ page }) => {
    const account = newAccount("unverified");
    await submitSignUp(page, account);
    await dialog(page, "Check your email").getByRole("button", { name: "Done" }).click();

    await signIn(page, account);
    // Check your email again (#379), and the new link returns to this page.
    await expect(dialog(page, "Check your email")).toContainText(`We sent a new link to ${account.email}.`);

    await page.goto(await verificationLink(account.email, 2));
    await expect(accountButton(page, account)).toBeVisible();
  });

  test("a wrong password shows the server's reason and keeps the dialog open", async ({ page, browser }) => {
    const account = newAccount("wrongpw");
    const other = await freshPage(browser);
    await signUp(other, account);
    await other.context().close();

    await signIn(page, account, testPassword());
    await expect(dialog(page).getByRole("alert")).toHaveText("Wrong email or password");
    await expect(dialog(page)).toBeVisible();

    await dialog(page).getByLabel("Password", { exact: true }).fill(account.password);
    await dialog(page).getByRole("button", { name: "Sign in", exact: true }).click();
    await expectToast(page, "Signed in");
    await expect(accountButton(page, account)).toBeVisible();
  });

  test("create account with a taken email answers like a new one, and the account keeps its password", async ({ page, browser }) => {
    const account = newAccount("taken");
    const other = await freshPage(browser);
    await signUp(other, account);
    await other.context().close();

    await submitSignUp(page, { ...account, name: "Someone Else", password: testPassword() });
    await expect(dialog(page, "Check your email")).toContainText(account.email);
    await dialog(page, "Check your email").getByRole("button", { name: "Done" }).click();

    await signIn(page, account);
    await expectToast(page, "Signed in");
    await expect(accountButton(page, account)).toBeVisible();
  });

  test("Sign out everywhere ends the account's sessions on other devices", async ({ page, browser }) => {
    const account = newAccount("everywhere");
    await signUp(page, account);

    const laptop = await freshPage(browser);
    await signIn(laptop, account);
    await expect(accountButton(laptop, account)).toBeVisible();

    await openAccountMenu(page, account);
    await page.getByRole("menuitem", { name: "Sign out everywhere" }).click();
    await expectToast(page, "Signed out on every device");
    await expect(signInButton(page)).toBeVisible();

    await laptop.reload();
    await expect(signInButton(laptop)).toBeVisible();
    await laptop.context().close();
  });
});

test.describe("the access code next to accounts", () => {
  test("a write gate opens the dialog on the access code, which still records", async ({ page }) => {
    await page.goto("/players");
    await page.getByPlaceholder("Player name").fill("E2E Accounts Gate Probe");
    await page.getByRole("button", { name: "Add player" }).click();

    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).getByRole("tab", { name: "Access code" })).toHaveAttribute("aria-selected", "true");
    await dialog(page).locator("input[type=password]").fill(process.env.PONGHUB_SHARED_SECRET!);
    await dialog(page).getByRole("button", { name: "Sign in", exact: true }).click();
    await expectToast(page, "Signed in");
    await expect(dialog(page)).toHaveCount(0);
    await expect(header(page).getByRole("button", { name: "Signed in" })).toBeVisible();
  });

  test("an account without the code is offered it, and Sign out ends both", async ({ page }) => {
    const account = newAccount("code");
    await signUp(page, account);
    await openAccountMenu(page, account);
    await page.getByRole("menuitem", { name: "Enter access code" }).click();
    await expect(dialog(page).getByRole("tab", { name: "Access code" })).toHaveAttribute("aria-selected", "true");
    await dialog(page).locator("input[type=password]").fill(process.env.PONGHUB_SHARED_SECRET!);
    await dialog(page).getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);

    await openAccountMenu(page, account);
    await expect(page.getByRole("menuitem", { name: "Enter access code" })).toHaveCount(0);
    await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
    await expect(signInButton(page)).toBeVisible();
    expect(await page.evaluate(() => window.localStorage.getItem("ponghub:auth-token"))).toBeNull();
  });
});

const VIEWPORTS = [
  { name: "desktop", size: { width: 1280, height: 800 } },
  { name: "mobile", size: { width: 375, height: 700 } },
];

for (const { name, size } of VIEWPORTS) {
  test.describe(`a11y (${name})`, () => {
    test.use({ viewport: size });

    test("sign-in dialog: account, create account and access code", async ({ page }) => {
      await openSignIn(page);
      await expectNoA11yViolations(page);
      await dialog(page).getByRole("button", { name: "Create account", exact: true }).click();
      await expect(dialog(page, "Create account")).toBeVisible();
      await expectNoA11yViolations(page);
      await dialog(page, "Create account").getByRole("tab", { name: "Access code" }).click();
      await expect(dialog(page).locator("input[type=password]")).toBeVisible();
      await expectNoA11yViolations(page);
    });

    test("check your email and the account menu", async ({ page }) => {
      const account = newAccount(`a11y-${name}`);
      await submitSignUp(page, account);
      await expect(dialog(page, "Check your email")).toContainText(account.email);
      await expectNoA11yViolations(page);
      await page.goto(await verificationLink(account.email));
      await accountButton(page, account).click();
      if (name === "desktop") {
        await expect(page.getByRole("menu")).toBeVisible();
        await expect(page.getByRole("menuitem", { name: "Sign out everywhere" })).toBeVisible();
      } else {
        // Below lg the menu is a bottom sheet, like the tab bar's More.
        const sheet = page.getByRole("dialog", { name: "Account" });
        await expect(sheet).toBeVisible();
        await expect(sheet.getByRole("button", { name: "Sign out everywhere" })).toBeVisible();
      }
      await expectNoA11yViolations(page);
    });
  });
}
