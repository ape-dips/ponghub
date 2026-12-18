import type { APIRequestContext, Browser, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { signUpVerified } from "./email";
import { expectNoA11yViolations } from "../support/axe";
import { waitForHydration } from "../support/hydration";
import { makeLeagueAdmin, registerLeague, type TestLeague } from "../support/leagues";
import { ownNetwork } from "./network";
import { expectNoLeftoverStreamedCopy } from "../support/streaming";
import { testPassword } from "../../fixtures/passwords";

// The combined Leaderboard at / (#333), with the `accounts` toggle on: every
// league's players in one table with a League column, and for someone signed in
// but in no league, the invite code field above it. Other specs add leagues and
// players too, so this one finds its own rows by their unique names.

test.describe.configure({ mode: "serial" });

type Player = { id: number; name: string };

const PASSWORD = testPassword();
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

let league: TestLeague;
let players: [Player, Player];

async function signUp(request: APIRequestContext, baseURL: string, label: string, inviteCode?: string) {
  const id = unique();
  const data = { email: `e2e-combined-${label}-${id}@example.com`, password: PASSWORD, name: `E2E Combined ${label} ${id}`, inviteCode };
  return signUpVerified(request, data, baseURL);
}

/** A browser signed in as a new account in no league. */
async function leaguelessPage(browser: Browser, baseURL: string, viewport: { width: number; height: number }): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport, extraHTTPHeaders: ownNetwork() });
  const page = await context.newPage();
  await signUp(page.request, baseURL, "nobody");
  return page;
}

/** The table row of `name`. */
const rowOf = (page: Page, name: string) => page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });

/** The visible page. Text queries go through it. */
const main = (page: Page) => page.getByRole("main");

/**
 * On a phone, every row: other specs' leagues may push this spec's players
 * past the top 10. Waits for the table first, since the page streams in and
 * the Show all button comes with it, and for hydration, so the click lands.
 */
async function showEveryRow(page: Page) {
  await waitForHydration(page);
  await expect(main(page).getByRole("table")).toBeVisible();
  const showAll = main(page).getByRole("button", { name: /^Show all \d+ players$/ });
  if ((await showAll.count()) === 0) return;
  await showAll.click();
  await expect(main(page).getByRole("button", { name: "Show top 10" })).toHaveAttribute("aria-expanded", "true");
}

test.beforeAll(async ({ playwright }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL!;
  const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL, ...ownNetwork() } });
  league = await registerLeague("combined");
  const admin = await signUp(api, baseURL, "admin", league.inviteCode);
  await makeLeagueAdmin(admin.id, league.id);
  const id = unique();
  const post = async <T,>(path: string, data: unknown): Promise<T> => {
    const response = await api.post(`/backend/league/${league.id}${path}`, { data });
    expect(response.status(), await response.text()).toBe(201);
    return (await response.json()) as T;
  };
  players = [await post<Player>("/players", { name: `E2E Combined Ada ${id}` }), await post<Player>("/players", { name: `E2E Combined Bo ${id}` })];
  await post("/matches", { playerOneId: players[0].id, playerTwoId: players[1].id, winnerId: players[0].id, scores: [11, 4] });
  await api.dispose();
});

test.describe("combined Leaderboard", () => {
  test("lists a league's players with a link to their league and to their insights there", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeVisible();
    await expect(main(page).getByText("Ratings are per league, so the order across leagues is just for fun.")).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "League" })).toBeVisible();

    const [ada, bo] = players;
    const row = rowOf(page, ada.name);
    await expect(row.getByRole("link", { name: league.name })).toHaveAttribute("href", `/league/${league.id}`);
    await expect(row.getByRole("link", { name: ada.name, exact: true })).toHaveAttribute("href", `/league/${league.id}/players/insights?player=${ada.id}`);
    await expect(rowOf(page, bo.name)).toBeVisible();
    // Signed out: no join entry.
    await expect(page.getByRole("region", { name: "Join a league" })).toHaveCount(0);

    await row.getByRole("link", { name: league.name }).click();
    await expect(page).toHaveURL(`/league/${league.id}`);
    await expect(rowOf(page, ada.name)).toBeVisible();
    // A league's own Leaderboard has no League column.
    await expect(page.getByRole("columnheader", { name: "League" })).toHaveCount(0);
  });

  test("the combined and a league's Leaderboard leave no hidden copy of the page", async ({ page }) => {
    // The account session loads while / is still streaming in (#386).
    await page.goto("/");
    await expect(page.locator("#content #leaderboard-rankings")).toBeVisible();
    await expectNoLeftoverStreamedCopy(page);

    await page.goto(`/league/${league.id}`);
    await expect(page.locator("#content #leaderboard-rankings")).toBeVisible();
    await expectNoLeftoverStreamedCopy(page);
  });

  test("on a phone the league is under the name, without a column", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await showEveryRow(page);
    const row = rowOf(page, players[0].name);
    // The League cell's link is still in the DOM, only hidden below `sm`.
    await expect(row.getByText(league.name, { exact: true }).filter({ visible: true })).toHaveCount(1);
    await expect(row.getByRole("link", { name: league.name })).toBeHidden();
    await expect(page.getByRole("columnheader", { name: "League" })).toBeHidden();
    await expectNoA11yViolations(page);
  });

  test("someone in no league joins one from above the table", async ({ browser, baseURL }) => {
    const page = await leaguelessPage(browser, baseURL!, { width: 1280, height: 900 });
    await page.goto("/");
    const join = page.getByRole("region", { name: "Join a league" });
    await expect(join).toBeVisible();
    await expectNoA11yViolations(page);

    const code = join.getByLabel("Invite code");
    await code.fill("not-a-code");
    await join.getByRole("button", { name: "Join" }).click();
    await expect(join.getByText("Wrong invite code")).toBeVisible();
    await expect(code).toBeFocused();

    await code.fill(league.inviteCode);
    await join.getByRole("button", { name: "Join" }).click();
    await expect(join.getByRole("status")).toHaveText(`Joined ${league.name}.`);
    const goTo = join.getByRole("link", { name: `Go to ${league.name}` });
    await expect(goTo).toBeFocused();
    await goTo.click();
    await expect(page).toHaveURL(`/league/${league.id}`);

    // In a league now: / has no join entry, and the switcher's All leagues comes back here.
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Join a league" })).toHaveCount(0);
    const switcher = page.getByRole("banner").getByRole("button", { name: "All leagues: switch league" });
    await switcher.click();
    await expect(page.getByRole("menuitem", { name: "All leagues" })).toHaveAttribute("aria-current", "page");
    await page.getByRole("menuitem", { name: league.name }).click();
    await expect(page).toHaveURL(`/league/${league.id}`);
    await page.getByRole("banner").getByRole("button", { name: `${league.name}: switch league` }).click();
    await page.getByRole("menuitem", { name: "All leagues" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.context().close();
  });

  test("on a phone the join entry fits and passes axe", async ({ browser, baseURL }) => {
    const page = await leaguelessPage(browser, baseURL!, { width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Join a league" }).getByLabel("Invite code")).toBeVisible();
    await expectNoA11yViolations(page);
    await page.context().close();
  });
});
