import type { Browser, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { expectNoA11yViolations } from "../support/axe";
import { expectToast, watchToasts } from "../support/toasts";
import { ownNetwork } from "./network";

// The account UI (#267), with the `accounts` toggle on: playwright.accounts.config.ts
// runs this folder against its own toggle-on build and Redis namespace. Every test
// signs up its own account, so tests don't share state and can run in parallel.

const PASSWORD = "correct-horse-battery";

const newAccount = (label: string) => {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return { name: `E2E ${label} ${id}`, email: `e2e-${label}-${id}@example.com`, password: PASSWORD };
};
type Account = ReturnType<typeof newAccount>;

const header = (page: Page) => page.getByRole("banner");
const signInButton = (page: Page) => header(page).getByRole("button", { name: "Sign in", exact: true });
const dialog = (page: Page, name: "Sign in" | "Create account" = "Sign in") => page.getByRole("dialog", { name });
const accountButton = (page: Page, account: Account) => header(page).getByRole("button", { name: account.name });

async function openSignIn(page: Page) {
  await page.goto("/");
  await signInButton(page).click();
  await expect(dialog(page)).toBeVisible();
}

async function signUp(page: Page, account: Account) {
  await openSignIn(page);
  await dialog(page).getByRole("button", { name: "Create account", exact: true }).click();
  const form = dialog(page, "Create account");
  await form.getByLabel("Name").fill(account.name);
  await form.getByLabel("Email").fill(account.email);
  await form.getByLabel("Password").fill(account.password);
  await form.getByRole("button", { name: "Create account", exact: true }).click();
  await expectToast(page, "Account created");
  await expect(accountButton(page, account)).toBeVisible();
}

async function signIn(page: Page, account: Account, password = account.password) {
  await openSignIn(page);
  await dialog(page).getByLabel("Email").fill(account.email);
  await dialog(page).getByLabel("Password").fill(password);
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
  test("sign up signs in, shows the name, survives a reload, and Sign out ends it", async ({ page }) => {
    const account = newAccount("signup");
    await signUp(page, account);
    await expect(dialog(page, "Create account")).toHaveCount(0);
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

  test("a wrong password shows the server's reason and keeps the dialog open", async ({ page, browser }) => {
    const account = newAccount("wrongpw");
    const other = await freshPage(browser);
    await signUp(other, account);
    await other.context().close();

    await signIn(page, account, "not-the-password");
    await expect(dialog(page).getByRole("alert")).toHaveText("Wrong email or password");
    await expect(dialog(page)).toBeVisible();

    await dialog(page).getByLabel("Password").fill(account.password);
    await dialog(page).getByRole("button", { name: "Sign in", exact: true }).click();
    await expectToast(page, "Signed in");
    await expect(accountButton(page, account)).toBeVisible();
  });

  test("sign up with a taken email says so", async ({ page, browser }) => {
    const account = newAccount("taken");
    const other = await freshPage(browser);
    await signUp(other, account);
    await other.context().close();

    await openSignIn(page);
    await dialog(page).getByRole("button", { name: "Create account", exact: true }).click();
    const form = dialog(page, "Create account");
    await form.getByLabel("Name").fill("Someone Else");
    await form.getByLabel("Email").fill(account.email);
    await form.getByLabel("Password").fill(PASSWORD);
    await form.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(form.getByRole("alert")).toHaveText("An account with that email already exists");
    await expect(form).toBeVisible();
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

    test("account menu", async ({ page }) => {
      const account = newAccount(`a11y-${name}`);
      await signUp(page, account);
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
