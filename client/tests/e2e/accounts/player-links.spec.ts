import type { Browser, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { expectNoA11yViolations } from "../support/axe";
import { makeCreator, makeLeagueAdmin, registerLeague, type TestLeague } from "../support/leagues";
import { ownNetwork } from "./network";

// Accounts linked to players (#332), with the `accounts` toggle on: in League
// settings > Members an admin links a member to their player from before, or
// gives a member with no player (a league's creator) a new one; renaming the
// account in Profile renames the player on the Leaderboard; Unlink (#343) undoes
// a wrong link and gives the player its old name back. Accounts are made
// through the API; other people sign up in browser contexts of their own.

type Account = { id: string; name: string };
type ApiPlayer = { id: number; name: string };

const PASSWORD = "correct-horse-battery";
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function signUp(page: Page, baseURL: string, label: string, inviteCode?: string): Promise<Account> {
  const id = unique();
  const data = { name: `E2E ${label} ${id}`, email: `e2e-player-links-${id}@example.com`, password: PASSWORD, inviteCode };
  const response = await page.request.post("/backend/auth/signup", { data, headers: { Origin: baseURL } });
  expect(response.status(), await response.text()).toBe(201);
  const { user } = (await response.json()) as { user: { id: string } };
  return { id: user.id, name: data.name };
}

async function leaguePlayers(page: Page, league: TestLeague): Promise<ApiPlayer[]> {
  const response = await page.request.get(`/backend/league/${league.id}/players`);
  expect(response.status()).toBe(200);
  return (await response.json()) as ApiPlayer[];
}

async function post<T>(page: Page, baseURL: string, path: string, data: unknown): Promise<T> {
  const response = await page.request.post(path, { data, headers: { Origin: baseURL } });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as T;
}

const members = (page: Page) => page.getByRole("region", { name: "Members" });
const panel = (page: Page, name: string) => members(page).getByRole("form", { name: `${name}'s player` });

test.use({ extraHTTPHeaders: async ({}, provide) => provide(ownNetwork()) });

test.describe("linking accounts to players", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("an admin links a member to their player from before, and the member's new name shows on the Leaderboard", async ({ page, baseURL, browser }) => {
    const league = await registerLeague("links");
    const admin = await signUp(page, baseURL!, "admin", league.inviteCode);
    await makeLeagueAdmin(admin.id, league.id);
    const { context: memberContext, page: memberPage, account: member } = await memberSignsUp(browser, baseURL!, league);
    try {
      // A player from before accounts, with a match, so it's on the Leaderboard.
      const older = await post<ApiPlayer>(page, baseURL!, `/backend/league/${league.id}/players`, { name: `Old ${unique()}` });
      const adminPlayer = (await leaguePlayers(page, league)).find((p) => p.name === admin.name)!;
      await post(page, baseURL!, `/backend/league/${league.id}/matches`, {
        playerOneId: older.id,
        playerTwoId: adminPlayer.id,
        winnerId: older.id,
        scores: [11, 6],
      });

      await page.goto(`/league/${league.id}/settings/members`);
      // Joining gave the member a player with their name.
      await expect(members(page).getByText(`Plays as ${member.name}`)).toBeVisible();
      await members(page).getByRole("button", { name: `Change player for ${member.name}` }).click();
      const form = panel(page, member.name);
      const picker = form.getByRole("combobox", { name: `${member.name}'s player` });
      await expect(picker).toBeFocused();
      await expect(form.getByRole("button", { name: /^Create/ })).toHaveCount(0);
      await expectNoA11yViolations(page);

      await picker.fill(older.name);
      await page.keyboard.press("Enter");
      // Before Link, the panel says exactly what it will do.
      await expect(form.getByText(`${older.name} is renamed ${member.name}. ${member.name} is deleted, which only works while it has no matches.`)).toBeVisible();
      await form.getByRole("button", { name: "Link", exact: true }).click();

      await expect(form).toHaveCount(0);
      await expect(members(page).getByRole("status").filter({ hasText: `Linked to ${older.name}, now named ${member.name}.` })).toBeVisible();
      await expect(members(page).getByRole("button", { name: `Change player for ${member.name}` })).toBeFocused();
      // The player made at join had no matches, so it's gone; the older one has the member's name.
      expect((await leaguePlayers(page, league)).map((p) => [p.id, p.name])).toEqual([
        [adminPlayer.id, admin.name],
        [older.id, member.name],
      ]);

      // The member renames themselves in Profile; the Leaderboard follows.
      const renamed = `${member.name} R`;
      await memberPage.goto("/settings/profile");
      await memberPage.getByLabel("Name", { exact: true }).fill(renamed);
      await memberPage.getByRole("button", { name: "Save" }).click();
      await expect(memberPage.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
      await memberPage.goto(`/league/${league.id}`);
      await expect(memberPage.getByRole("main").getByText(renamed, { exact: true }).first()).toBeVisible();
      await expect(memberPage.getByRole("main").getByText(older.name, { exact: true })).toHaveCount(0);
    } finally {
      await memberContext.close();
    }
  });

  test("a league's creator has no player until an admin creates one, by keyboard", async ({ page, baseURL }) => {
    const league = await registerLeague("creator");
    const creator = await signUp(page, baseURL!, "creator");
    await makeCreator(creator.id, league.id);
    expect(await leaguePlayers(page, league)).toEqual([]);

    await page.goto(`/league/${league.id}/settings/members`);
    await expect(members(page).getByText("No player")).toBeVisible();
    const add = members(page).getByRole("button", { name: "Link player for yourself" });
    await add.focus();
    await page.keyboard.press("Enter");
    const form = panel(page, creator.name);
    await expect(form.getByRole("combobox", { name: `${creator.name}'s player` })).toBeFocused();
    await expectNoA11yViolations(page);

    // Escape closes the panel and returns focus to the button that opened it.
    await page.keyboard.press("Escape");
    await expect(form).toHaveCount(0);
    await expect(add).toBeFocused();

    await page.keyboard.press("Enter");
    const create = form.getByRole("button", { name: `Create player named ${creator.name}` });
    await expect(form.getByRole("combobox")).toBeFocused();
    await create.focus();
    await expect(create).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(form).toHaveCount(0);
    await expect(members(page).getByRole("status").filter({ hasText: `Created the player ${creator.name}.` })).toBeVisible();
    await expect(members(page).getByText(`Plays as ${creator.name}`)).toBeVisible();
    await expect(members(page).getByRole("button", { name: "Change player for yourself" })).toBeFocused();
    expect((await leaguePlayers(page, league)).map((p) => p.name)).toEqual([creator.name]);
  });

  test("an admin unlinks a wrong link by keyboard, and the player gets its old name back", async ({ page, baseURL, browser }) => {
    const league = await registerLeague("unlink");
    const admin = await signUp(page, baseURL!, "admin", league.inviteCode);
    await makeLeagueAdmin(admin.id, league.id);
    const { context: memberContext, account: member } = await memberSignsUp(browser, baseURL!, league);
    try {
      const older = await post<ApiPlayer>(page, baseURL!, `/backend/league/${league.id}/players`, { name: `Old ${unique()}` });
      const linked = await page.request.put(`/backend/leagues/${league.id}/members/${member.id}/player`, {
        data: { playerId: older.id },
        headers: { Origin: baseURL! },
      });
      expect(linked.status(), await linked.text()).toBe(200);

      await page.goto(`/league/${league.id}/settings/members`);
      await expect(members(page).getByText(`Plays as ${member.name}`)).toBeVisible();
      const unlink = members(page).getByRole("button", { name: `Unlink ${member.name}'s player` });
      await unlink.focus();
      await expect(unlink).toBeFocused();
      await page.keyboard.press("Enter");
      const confirm = members(page).getByRole("group", { name: "Unlink" });
      await expect(confirm).toContainText(`Unlink ${member.name}'s player? ${member.name} goes back to the name ${older.name} and keeps its matches.`);
      await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
      await expectNoA11yViolations(page);

      // Escape cancels and returns focus to Unlink.
      await page.keyboard.press("Escape");
      await expect(confirm).toHaveCount(0);
      await expect(unlink).toBeFocused();

      await page.keyboard.press("Enter");
      await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(confirm.getByRole("button", { name: "Unlink" })).toBeFocused();
      await page.keyboard.press("Enter");

      await expect(confirm).toHaveCount(0);
      await expect(members(page).getByRole("status").filter({ hasText: `Unlinked ${older.name}.` })).toBeVisible();
      await expect(members(page).getByText("No player")).toBeVisible();
      await expect(members(page).getByRole("button", { name: `Link player for ${member.name}` })).toBeFocused();
      expect((await leaguePlayers(page, league)).find((p) => p.id === older.id)?.name).toBe(older.name);
    } finally {
      await memberContext.close();
    }
  });
});

/** Someone else joins `league` in a browser context of their own, and stays signed in there. */
async function memberSignsUp(browser: Browser, baseURL: string, league: TestLeague) {
  const context = await browser.newContext({ baseURL, extraHTTPHeaders: ownNetwork() });
  const page = await context.newPage();
  const account = await signUp(page, baseURL, "member", league.inviteCode);
  return { context, page, account };
}
