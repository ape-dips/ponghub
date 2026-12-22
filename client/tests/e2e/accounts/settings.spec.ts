import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { signUpVerified } from "./email";
import { expectNoA11yViolations } from "../support/axe";
import { expectToast, watchToasts } from "../support/toasts";
import { makeLeagueAdmin, makeSiteAdmin, registerLeague } from "../support/leagues";
import { ownNetwork } from "./network";
import { testPassword } from "../../fixtures/passwords";

// Settings pages (#325), with the `accounts` toggle on: /settings and its
// sections, the side menu from lg and the list below it, focus on navigation
// and around confirms, and axe on each section. Accounts are made through the
// API with the page's own request context, so the browser shares the session
// cookie; account-ui.spec.ts covers signing up through the dialog.

type Account = { id: string; name: string; email: string };

const PASSWORD = testPassword();
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function signUp(page: Page, baseURL: string, label: string, inviteCode?: string): Promise<Account> {
  const id = unique();
  const data = { name: `E2E ${label} ${id}`, email: `e2e-settings-${id}@example.com`, password: PASSWORD, inviteCode };
  const user = await signUpVerified(page.request, data, baseURL);
  return { id: user.id, name: data.name, email: data.email };
}

const section = (page: Page, name: string) => page.getByRole("region", { name });
const sectionHeading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true }).filter({ visible: true });

test.use({ extraHTTPHeaders: async ({}, provide) => provide(ownNetwork()) });
test.beforeEach(({ page }) => watchToasts(page));

test.describe("settings, desktop", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("signed out, settings opens the sign-in dialog", async ({ page }) => {
    await page.goto("/settings/profile");
    await expect(page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
  });

  test("the account menu opens Profile, renaming saves, and the side menu moves focus to each section", async ({ page, baseURL }) => {
    const account = await signUp(page, baseURL!, "profile");
    await page.goto("/");
    await page.getByRole("banner").getByRole("button", { name: account.name }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings\/profile$/);

    const profile = section(page, "Profile");
    await expect(profile).toContainText(account.email);
    await expect(profile).toContainText("Used to sign in. Only you see it.");
    await expect(profile.getByText("Added", { exact: true })).toBeVisible();
    await expectNoA11yViolations(page);

    const renamed = `${account.name} R`;
    await profile.getByLabel("Name").fill(renamed);
    await profile.getByRole("button", { name: "Save" }).click();
    await expect(profile.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
    await expect(page.getByRole("banner").getByRole("button", { name: renamed })).toBeVisible();

    const menu = page.getByRole("navigation", { name: "Settings" });
    await expect(menu.getByRole("link", { name: "Profile" })).toHaveAttribute("aria-current", "page");
    // Not a site admin: no Site group.
    await expect(menu.getByRole("link", { name: "Site admins" })).toHaveCount(0);
    for (const name of ["Appearance", "Your leagues", "Privacy"]) {
      await menu.getByRole("link", { name }).click();
      await expect(sectionHeading(page, name)).toBeFocused();
      await expectNoA11yViolations(page);
    }
  });

  test("sign-in methods: an account's only method can't be removed, and says why (#361)", async ({ page, baseURL }) => {
    await signUp(page, baseURL!, "methods");
    await page.goto("/settings/profile");

    // No social sign-in is set up on this server: the list is the password alone.
    const methods = section(page, "Profile").getByRole("list");
    await expect(methods.getByRole("listitem")).toHaveCount(1);
    const remove = methods.getByRole("button", { name: "Remove password" });
    await expect(remove).toHaveAttribute("aria-disabled", "true");
    await expect(remove).toHaveAccessibleDescription("Your password is your only way to sign in, so it stays.");
    // Playwright won't click an aria-disabled button; a keyboard user can still press it.
    await remove.focus();
    await page.keyboard.press("Enter");
    await expect(methods.getByRole("group")).toHaveCount(0);
    await expectNoA11yViolations(page);
  });

  test("appearance picks a theme for this device", async ({ page, baseURL }) => {
    await signUp(page, baseURL!, "theme");
    await page.goto("/settings/appearance");
    const theme = page.getByRole("radio", { name: /Isak Numbah One/ });
    await theme.check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "isak");
    await page.reload();
    await expect(page.getByRole("radio", { name: /Isak Numbah One/ })).toBeChecked();
  });

  test("your leagues: a wrong code keeps what you typed, joining links to the league, and Leave asks first", async ({ page, baseURL }) => {
    const league = await registerLeague("settings");
    const account = await signUp(page, baseURL!, "leagues");
    await page.goto("/settings/leagues");
    const leagues = section(page, "Your leagues");
    await expect(leagues).toContainText("You're not in a league yet.");

    const code = leagues.getByLabel("Invite code");
    await code.fill("not-a-code");
    await leagues.getByRole("button", { name: "Join" }).click();
    await expect(leagues.getByText("Wrong invite code")).toBeVisible();
    await expect(code).toHaveValue("not-a-code");
    await expect(code).toBeFocused();

    await code.fill(league.inviteCode);
    await leagues.getByRole("button", { name: "Join" }).click();
    await expect(leagues.getByRole("status").filter({ hasText: `Joined ${league.name}.` })).toBeVisible();
    await expect(leagues.getByRole("link", { name: `Go to ${league.name}` })).toBeFocused();
    await expect(leagues.getByRole("listitem").filter({ hasText: league.name })).toContainText("Member");

    const leave = leagues.getByRole("button", { name: `Leave ${league.name}` });
    await leave.click();
    const cancel = leagues.getByRole("group", { name: "Leave" }).getByRole("button", { name: "Cancel" });
    await expect(cancel).toBeFocused();
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");
    await expect(leave).toBeFocused();

    // The only admin can't leave, and the button says why.
    await makeLeagueAdmin(account.id, league.id);
    await page.reload();
    await expect(leave).toHaveAttribute("aria-disabled", "true");
    await expect(leave).toHaveAccessibleDescription("You're its only admin. Make someone else admin before you leave.");
  });

  test("privacy: delete account needs the password, refuses a wrong one, then signs out", async ({ page, baseURL }) => {
    await signUp(page, baseURL!, "delete");
    await page.goto("/settings/privacy");
    const privacy = section(page, "Privacy");
    await expect(privacy.getByRole("link", { name: "Download" })).toHaveAttribute("href", "/backend/auth/me/export");

    const remove = privacy.getByRole("button", { name: "Delete account" });
    await expect(remove).toHaveAttribute("aria-disabled", "true");
    // Playwright won't click an aria-disabled button; a keyboard user can still press it.
    await remove.focus();
    await page.keyboard.press("Enter");
    const password = privacy.getByLabel("Password", { exact: true });
    await expect(password).toBeFocused();
    await expect(password).toHaveAttribute("type", "password");

    await password.fill(`${PASSWORD}x`);
    await remove.click();
    await expect(password).toHaveAccessibleDescription("Wrong password");
    await expect(password).toBeFocused();
    await expectNoA11yViolations(page);

    await password.fill(PASSWORD);
    await remove.click();
    await expectToast(page, "Account deleted");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("banner").getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  });

  test("site admins see the Site group: create a league, add and remove a site admin", async ({ page, browser, baseURL }) => {
    const admin = await signUp(page, baseURL!, "siteadmin");
    await makeSiteAdmin(admin.id);
    const otherContext = await browser.newContext({ baseURL, extraHTTPHeaders: ownNetwork() });
    const other = await signUp(await otherContext.newPage(), baseURL!, "candidate");
    await otherContext.close();

    await page.goto("/settings/site/leagues");
    const leagues = section(page, "Leagues");
    await expect(leagues.getByRole("table")).toContainText("Not recorded");
    await leagues.getByRole("button", { name: "Create league" }).click();
    await expect(leagues.getByText("Enter a name for the league")).toBeVisible();
    const name = `E2E Created ${unique()}`;
    await leagues.getByLabel("Name", { exact: true }).fill(name);
    await leagues.getByRole("button", { name: "Create league" }).click();
    await expect(leagues.getByRole("status").filter({ hasText: `Created ${name}. You're its admin. Invite code:` })).toBeVisible();
    await expect(leagues.getByRole("link", { name: "Open its settings" })).toBeFocused();
    await expect(leagues.getByRole("table")).toContainText(name);
    await expectNoA11yViolations(page);

    await page.getByRole("navigation", { name: "Settings" }).getByRole("link", { name: "Site admins" }).click();
    const admins = section(page, "Site admins");
    const you = admins.getByRole("button", { name: `Remove ${admin.name}` });
    await expect(you).toHaveAttribute("aria-disabled", "true");
    await expect(you).toHaveAccessibleDescription("Another site admin has to remove you.");

    await admins.getByLabel("Find an account").fill(other.name);
    await expect(admins.getByRole("button", { name: `Add ${other.name}` })).toBeVisible();
    // Site admins see names, never another person's email (#470).
    await expect(admins).not.toContainText(other.email);
    await expect(admins).not.toContainText(admin.email);
    await admins.getByRole("button", { name: `Add ${other.name}` }).click();
    const make = admins.getByRole("group", { name: "Make site admin" });
    await expect(make.getByRole("button", { name: "Cancel" })).toBeFocused();
    await expectNoA11yViolations(page);
    await make.getByRole("button", { name: "Make site admin" }).click();
    await expect(admins.getByRole("status").filter({ hasText: `${other.name} is now a site admin.` })).toBeVisible();
    await expect(admins.getByLabel("Find an account")).toBeFocused();

    await admins.getByRole("button", { name: `Remove ${other.name}` }).click();
    await admins.getByRole("group", { name: "Remove" }).getByRole("button", { name: "Remove" }).click();
    await expect(admins.getByRole("status").filter({ hasText: `${other.name} is no longer a site admin.` })).toBeVisible();
    await expect(sectionHeading(page, "Site admins")).toBeFocused();
  });
});

test.describe("settings, phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the list leads to each section, and back returns focus to its link", async ({ page, baseURL }) => {
    await signUp(page, baseURL!, "phone");
    await page.goto("/settings");
    const list = page.getByRole("navigation", { name: "Settings" });
    await expectNoA11yViolations(page);
    await list.getByRole("link", { name: "Privacy" }).click();
    await expect(page).toHaveURL(/\/settings\/privacy$/);
    await expect(sectionHeading(page, "Privacy")).toBeFocused();
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(list.getByRole("link", { name: "Privacy" })).toBeFocused();
  });
});
