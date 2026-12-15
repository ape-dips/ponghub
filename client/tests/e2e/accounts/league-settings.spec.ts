import type { Browser, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { expectNoA11yViolations } from "../support/axe";
import { makeLeagueAdmin, makeSiteAdmin, registerLeague, type TestLeague } from "../support/leagues";
import { ownNetwork } from "./network";

// League settings (#326), with the `accounts` toggle on: /league/<id>/settings
// and its sections General, Members and Invite code, the header switcher's
// League settings and All leagues, focus around confirms, and axe on each
// section. Accounts are made through the API with the page's own request
// context, so the browser shares the session cookie; other people in the
// league sign up in contexts of their own.

type Account = { id: string; name: string; email: string };

const PASSWORD = "correct-horse-battery";
const LAST_ADMIN = "A league needs at least one admin. Make someone else an admin first.";
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function signUp(page: Page, baseURL: string, label: string, inviteCode?: string): Promise<Account> {
  const id = unique();
  const data = { name: `E2E ${label} ${id}`, email: `e2e-league-settings-${id}@example.com`, password: PASSWORD, inviteCode };
  const response = await page.request.post("/backend/auth/signup", { data, headers: { Origin: baseURL } });
  expect(response.status(), await response.text()).toBe(201);
  const { user } = (await response.json()) as { user: { id: string } };
  return { id: user.id, name: data.name, email: data.email };
}

/** Someone else joins `league`, in a browser context of their own. */
async function someoneJoins(browser: Browser, baseURL: string, league: TestLeague, label: string): Promise<Account> {
  const context = await browser.newContext({ baseURL, extraHTTPHeaders: ownNetwork() });
  try {
    return await signUp(await context.newPage(), baseURL, label, league.inviteCode);
  } finally {
    await context.close();
  }
}

/** Signs up in `league` and makes the account its admin. */
async function leagueAdmin(page: Page, baseURL: string, league: TestLeague, label: string): Promise<Account> {
  const account = await signUp(page, baseURL, label, league.inviteCode);
  await makeLeagueAdmin(account.id, league.id);
  return account;
}

const section = (page: Page, name: string) => page.getByRole("region", { name });
const sectionHeading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true }).filter({ visible: true });
const switcher = (page: Page) => page.getByRole("banner").getByRole("button", { name: /: switch league$/ });
const settingsUrl = (league: TestLeague, path = "") => `/league/${league.id}/settings${path}`;
/** A person's role menu button; its name ends with the role it shows. */
const roleButton = (page: Page, name: string) => section(page, "Members").getByRole("button", { name: `Role for ${name}:` });

/** A person's open role menu, named by its button (another one may still be closing). */
const roleMenu = (page: Page, name: string) => page.getByRole("menu", { name: `Role for ${name}:` });

/** Picks `role` from a person's role menu. */
async function pickRole(page: Page, name: string, role: "Admin" | "Member") {
  await roleButton(page, name).click();
  await roleMenu(page, name).getByRole("menuitemradio", { name: role }).click();
}

test.use({ extraHTTPHeaders: async ({}, provide) => provide(ownNetwork()) });

test.describe("league settings, desktop", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("the switcher offers League settings to admins only, All leagues to everyone, and keeps the section when switching", async ({ page, baseURL }) => {
    const managed = await registerLeague("managed");
    const joined = await registerLeague("joined");
    const account = await signUp(page, baseURL!, "switcher", managed.inviteCode);
    const join = await page.request.post("/backend/leagues/join", { data: { code: joined.inviteCode }, headers: { Origin: baseURL! } });
    expect(join.status(), await join.text()).toBe(200);

    // A member: All leagues (/, every league together, #333), but no League settings, and the page says why.
    await page.goto(`/league/${managed.id}/players`);
    await switcher(page).click();
    await expect(page.getByRole("menuitem", { name: "All leagues" })).toHaveAttribute("href", "/");
    await expect(page.getByRole("menuitem", { name: "League settings" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.goto(settingsUrl(managed));
    await expect(page.getByText("Only league admins can see this page.")).toBeVisible();

    // Its admin: League settings opens "<League> settings".
    await makeLeagueAdmin(account.id, managed.id);
    await page.goto(`/league/${managed.id}/players`);
    await switcher(page).click();
    await page.getByRole("menuitem", { name: "League settings" }).click();
    await expect(page).toHaveURL(new RegExp(`${settingsUrl(managed)}$`));
    await expect(page.getByRole("heading", { level: 1, name: `${managed.name} settings` })).toBeVisible();

    // On a settings section, the other league goes to its Leaderboard (only a member there), All leagues to /.
    await page.getByRole("navigation", { name: "Settings" }).getByRole("link", { name: "Members" }).click();
    await expect(sectionHeading(page, "Members")).toBeFocused();
    await switcher(page).click();
    await expect(page.getByRole("menuitem", { name: joined.name })).toHaveAttribute("href", `/league/${joined.id}`);
    await expect(page.getByRole("menuitem", { name: "All leagues" })).toHaveAttribute("href", "/");

    // ... and to the same section where you're its admin too.
    await makeLeagueAdmin(account.id, joined.id);
    await page.reload();
    await switcher(page).click();
    await page.getByRole("menuitem", { name: joined.name }).click();
    await expect(page).toHaveURL(new RegExp(`${settingsUrl(joined, "/members")}$`));
    await expect(sectionHeading(page, "Members")).toBeVisible();
  });

  test("general: an admin renames the league; a site admin deletes it with its name typed", async ({ page, baseURL }) => {
    const league = await registerLeague("general");
    const account = await leagueAdmin(page, baseURL!, league, "general");
    await page.goto(settingsUrl(league, "/general"));
    const general = section(page, "General");
    await expect(general.getByRole("button", { name: "Delete league" })).toHaveCount(0);
    await expectNoA11yViolations(page);

    const renamed = `${league.name} R`;
    await general.getByLabel("League name").fill(renamed);
    await general.getByRole("button", { name: "Save" }).click();
    await expect(general.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: `${renamed} settings` })).toBeVisible();

    // Only a site admin can delete a league.
    await makeSiteAdmin(account.id);
    await page.reload();
    const remove = general.getByRole("button", { name: "Delete league" });
    await expect(remove).toHaveAttribute("aria-disabled", "true");
    await general.getByLabel(`Type ${renamed} to confirm`).fill(renamed);
    await expect(remove).not.toHaveAttribute("aria-disabled");
    await expectNoA11yViolations(page);
    await remove.click();
    await expect(page).toHaveURL(/\/settings\/site\/leagues$/);
    await expect(section(page, "Leagues").getByRole("status").filter({ hasText: `Deleted ${renamed}.` })).toBeVisible();
    await expect(sectionHeading(page, "Leagues")).toBeFocused();
    await expect(section(page, "Leagues").getByRole("table")).not.toContainText(renamed);
  });

  test("members: a role change says so with Undo, the last admin's reason, and Remove moves focus to the next row", async ({ page, browser, baseURL }) => {
    const league = await registerLeague("members");
    const you = await leagueAdmin(page, baseURL!, league, "you");
    const first = await someoneJoins(browser, baseURL!, league, "first");
    const second = await someoneJoins(browser, baseURL!, league, "second");
    await page.goto(settingsUrl(league, "/members"));
    const members = section(page, "Members");
    await expect(members).toContainText("3 people");
    await expect(members.getByRole("button", { name: `Remove ${you.name}` })).toHaveCount(0);

    // The only admin: the role button says why, Member can't be picked, and Escape returns focus.
    const yours = roleButton(page, you.name);
    await expect(yours).toHaveAccessibleName(`Role for ${you.name}: Admin`);
    await expect(yours).toHaveAccessibleDescription(LAST_ADMIN);
    await yours.focus();
    await page.keyboard.press("Enter");
    await expect(roleMenu(page, you.name).getByRole("menuitemradio", { name: "Admin" })).toBeChecked();
    await expect(roleMenu(page, you.name).getByRole("menuitemradio", { name: "Member" })).toBeDisabled();
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");
    await expect(yours).toBeFocused();

    const firstRole = roleButton(page, first.name);
    await pickRole(page, first.name, "Admin");
    await expect(members.getByRole("status").filter({ hasText: `${first.name} is now an admin.` })).toBeVisible();
    await expect(firstRole).toHaveAccessibleName(`Role for ${first.name}: Admin`);
    await expect(firstRole).toBeFocused();
    await expect(yours).not.toHaveAccessibleDescription(LAST_ADMIN);
    await members.getByRole("button", { name: `Undo: make ${first.name} a member again` }).click();
    await expect(members.getByRole("status").filter({ hasText: `${first.name} is now a member.` })).toBeVisible();
    await expect(firstRole).toHaveAccessibleName(`Role for ${first.name}: Member`);
    await expect(firstRole).toBeFocused();

    // Remove asks first, with focus on Cancel; Escape returns to Remove.
    const removeFirst = members.getByRole("button", { name: `Remove ${first.name}` });
    await removeFirst.click();
    const confirm = members.getByRole("group", { name: "Remove" });
    await expect(confirm).toContainText(`Remove ${first.name} from ${league.name}? Their matches stay, and they can rejoin with the invite code.`);
    await expect(removeFirst).toHaveAttribute("aria-expanded", "true");
    await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");
    await expect(removeFirst).toBeFocused();
    await removeFirst.click();
    await confirm.getByRole("button", { name: "Remove" }).click();
    await expect(members.getByRole("status").filter({ hasText: `Removed ${first.name} from ${league.name}.` })).toBeVisible();
    await expect(members.getByRole("button", { name: `Remove ${second.name}` })).toBeFocused();
    await expect(members).toContainText("2 people");
  });

  test("members: making yourself a member asks first and lands on Your leagues", async ({ page, browser, baseURL }) => {
    const league = await registerLeague("demote");
    const you = await leagueAdmin(page, baseURL!, league, "demote");
    const other = await someoneJoins(browser, baseURL!, league, "other");
    await page.goto(settingsUrl(league, "/members"));
    const members = section(page, "Members");
    await pickRole(page, other.name, "Admin");
    await expect(members.getByRole("status").filter({ hasText: `${other.name} is now an admin.` })).toBeVisible();

    const yours = roleButton(page, you.name);
    await pickRole(page, you.name, "Member");
    const confirm = members.getByRole("group", { name: "Make me a member" });
    await expect(confirm).toContainText(`Make yourself a member? You lose access to ${league.name} settings.`);
    await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(yours).toBeFocused();
    await expect(yours).toHaveAccessibleName(`Role for ${you.name}: Admin`);

    await pickRole(page, you.name, "Member");
    await confirm.getByRole("button", { name: "Make me a member" }).click();
    await expect(page).toHaveURL(/\/settings\/leagues$/);
    const leagues = section(page, "Your leagues");
    await expect(leagues.getByRole("status").filter({ hasText: `You're now a member of ${league.name}.` })).toBeVisible();
    await expect(sectionHeading(page, "Your leagues")).toBeFocused();
    await expect(leagues.getByRole("listitem").filter({ hasText: league.name })).toContainText("Member");
  });

  test("invite code: Copy, and a new code after a confirm, with focus back on Copy", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const league = await registerLeague("invite");
    await leagueAdmin(page, baseURL!, league, "invite");
    await page.goto(settingsUrl(league, "/invite"));
    const invite = section(page, "Invite code");
    await expect(invite).toContainText(league.inviteCode);
    await expectNoA11yViolations(page);

    await invite.getByRole("button", { name: "Copy invite code" }).click();
    await expect(invite.getByRole("button", { name: "Copy invite code: copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(league.inviteCode);

    const ask = invite.getByRole("button", { name: "Get a new code" });
    await ask.click();
    const confirm = invite.getByRole("group", { name: "Get a new code" });
    await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(ask).toBeFocused();
    await ask.click();
    await confirm.getByRole("button", { name: "Get a new code" }).click();
    await expect(invite.getByRole("status").filter({ hasText: "New code ready. The old one no longer works." })).toBeVisible();
    await expect(invite.getByRole("button", { name: "Copy invite code" })).toBeFocused();
    await expect(invite).not.toContainText(league.inviteCode);
  });
});

test.describe("league settings, phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the list leads to each section, and back returns focus to its link", async ({ page, baseURL }) => {
    const league = await registerLeague("phone");
    await leagueAdmin(page, baseURL!, league, "phone");
    await page.goto(settingsUrl(league));
    const list = page.getByRole("navigation", { name: "Settings" });
    await expectNoA11yViolations(page);
    await list.getByRole("link", { name: "Members" }).click();
    await expect(page).toHaveURL(new RegExp(`${settingsUrl(league, "/members")}$`));
    await expect(sectionHeading(page, "Members")).toBeFocused();
    await expectNoA11yViolations(page);
    await page.getByRole("link", { name: `${league.name} settings` }).click();
    await expect(page).toHaveURL(new RegExp(`${settingsUrl(league)}$`));
    await expect(list.getByRole("link", { name: "Members" })).toBeFocused();
  });
});
