import type { Browser, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { signUpVerified } from "./email";
import { expectNoA11yViolations } from "../support/axe";
import { makeLeagueAdmin, registerLeague, type TestLeague } from "../support/leagues";
import { ownNetwork } from "./network";
import { testPassword } from "../../fixtures/passwords";

// Linking members to players with the same name in one go (#340), with the
// `accounts` toggle on: in League settings > Members one action reviews every
// exact-name pair, the admin unticks the ones that aren't right, and a pair the
// server refuses (409) is reported on its row without stopping the others.

type ApiPlayer = { id: number; name: string };

const PASSWORD = testPassword();
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const members = (page: Page) => page.getByRole("region", { name: "Members" });
const action = (page: Page, text: RegExp | string) => members(page).getByRole("button", { name: text });
const review = (page: Page) => members(page).getByRole("form", { name: "Link people to players with the same name" });

test.use({ extraHTTPHeaders: async ({}, provide) => provide(ownNetwork()) });

/** Signs `name` up with the league's invite code, in a browser context of its own that closes again. */
async function joins(browser: Browser, baseURL: string, league: TestLeague, name: string): Promise<string> {
  const context = await browser.newContext({ baseURL, extraHTTPHeaders: ownNetwork() });
  try {
    const page = await context.newPage();
    const id = unique();
    const user = await signUpVerified(page.request, { name, email: `e2e-same-name-${id}@example.com`, password: PASSWORD, inviteCode: league.inviteCode }, baseURL);
    return user.id;
  } finally {
    await context.close();
  }
}

async function post<T>(page: Page, baseURL: string, path: string, data: unknown): Promise<T> {
  const response = await page.request.post(path, { data, headers: { Origin: baseURL } });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as T;
}

async function leaguePlayers(page: Page, league: TestLeague): Promise<ApiPlayer[]> {
  const response = await page.request.get(`/backend/league/${league.id}/players`);
  expect(response.status()).toBe(200);
  return (await response.json()) as ApiPlayer[];
}

async function adminSignsUp(page: Page, baseURL: string, league: TestLeague) {
  const name = `E2E admin ${unique()}`;
  const user = await signUpVerified(page.request, { name, email: `e2e-same-name-${unique()}@example.com`, password: PASSWORD, inviteCode: league.inviteCode }, baseURL);
  await makeLeagueAdmin(user.id, league.id);
  return { id: user.id, name };
}

test.describe("linking members to players with the same name", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("the action isn't there when no free player has a member's name", async ({ page, baseURL, browser }) => {
    const league = await registerLeague("same-name-none");
    await adminSignsUp(page, baseURL!, league);
    await joins(browser, baseURL!, league, `E2E lone ${unique()}`);
    await post<ApiPlayer>(page, baseURL!, `/backend/league/${league.id}/players`, { name: `E2E other ${unique()}` });

    await page.goto(`/league/${league.id}/settings/members`);
    await expect(members(page).getByText(/^Plays as /)).toHaveCount(2);
    await expect(action(page, /with the same name/)).toHaveCount(0);
  });

  test("an admin reviews the pairs by keyboard, unticks one and a refused pair is reported on its row", async ({ page, baseURL, browser }) => {
    const league = await registerLeague("same-name");
    const admin = await adminSignsUp(page, baseURL!, league);
    const id = unique();
    // Players from before accounts, then the people they are sign up. Case doesn't matter for the match.
    const opponent = await post<ApiPlayer>(page, baseURL!, `/backend/league/${league.id}/players`, { name: `E2E Opponent ${id}` });
    const olderA = await post<ApiPlayer>(page, baseURL!, `/backend/league/${league.id}/players`, { name: `E2E Pair A ${id}` });
    const olderB = await post<ApiPlayer>(page, baseURL!, `/backend/league/${league.id}/players`, { name: `e2e pair b ${id}` });
    await post<ApiPlayer>(page, baseURL!, `/backend/league/${league.id}/players`, { name: `E2E Pair C ${id}` });
    const play = (playerId: number) =>
      post(page, baseURL!, `/backend/league/${league.id}/matches`, { playerOneId: playerId, playerTwoId: opponent.id, winnerId: playerId, scores: [11, 6] });
    await play(olderA.id);
    await play(olderA.id);
    await play(olderB.id);
    for (const letter of ["A", "B", "C"]) await joins(browser, baseURL!, league, `E2E Pair ${letter} ${id}`);

    await page.goto(`/league/${league.id}/settings/members`);
    const open = action(page, "Link 3 people to players with the same name");
    await open.focus();
    await page.keyboard.press("Enter");
    const form = review(page);
    const boxes = form.getByRole("checkbox");
    await expect(boxes).toHaveCount(3);
    await expect(boxes.first()).toBeFocused();
    await expect(form.getByText(`Player E2E Pair A ${id}, 2 matches`)).toBeVisible();
    await expect(form.getByText(`Player e2e pair b ${id}, 1 match`)).toBeVisible();
    await expect(form.getByText(`Player E2E Pair C ${id}, no matches`)).toBeVisible();
    await expectNoA11yViolations(page);

    // Escape closes the list and returns focus to the action.
    await page.keyboard.press("Escape");
    await expect(form).toHaveCount(0);
    await expect(open).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(boxes.first()).toBeFocused();
    // Untick Pair C with the keyboard: the button counts the ticked pairs.
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(boxes.nth(2)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(boxes.nth(2)).not.toBeChecked();
    await expect(form.getByRole("button", { name: "Link 2 people" })).toBeVisible();

    // Someone else gets Pair B's player first, so linking it is refused.
    const taken = await page.request.put(`/backend/leagues/${league.id}/members/${admin.id}/player`, {
      data: { playerId: olderB.id },
      headers: { Origin: baseURL! },
    });
    expect(taken.status(), await taken.text()).toBe(200);

    await form.getByRole("button", { name: "Link 2 people" }).click();
    await expect(form.getByRole("status").filter({ hasText: "Linked 1 person. 1 person could not be linked." })).toBeVisible();
    await expect(form.getByText(`Linked to E2E Pair A ${id}.`)).toBeVisible();
    await expect(form.getByRole("alert")).toContainText("is already linked to");
    await expectNoA11yViolations(page);

    const names = (await leaguePlayers(page, league)).map((p) => [p.id, p.name]);
    // A's older player has A's name, and A's empty player made at join is gone.
    expect(names).toContainEqual([olderA.id, `E2E Pair A ${id}`]);
    expect(names.filter(([, name]) => name === `E2E Pair A ${id} 2`)).toEqual([]);
    // C wasn't ticked: their older player is as it was.
    expect(names.filter(([, name]) => name === `E2E Pair C ${id}`)).toHaveLength(1);
    expect(names.filter(([, name]) => name === `E2E Pair C ${id} 2`)).toHaveLength(1);

    // Close: the action is back for the one pair left (Pair C), with focus on it.
    await form.getByRole("button", { name: "Close" }).click();
    await expect(form).toHaveCount(0);
    await expect(action(page, "Link 1 person to a player with the same name")).toBeFocused();
    await expect(members(page).getByText(`Plays as E2E Pair A ${id}`)).toBeVisible();
  });
});
