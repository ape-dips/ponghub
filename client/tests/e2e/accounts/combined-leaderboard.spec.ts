import type { APIRequestContext, Browser, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { signUpVerified } from "./email";
import { expectNoA11yViolations } from "../support/axe";
import { waitForHydration } from "../support/hydration";
import { makeLeagueAdmin, registerLeague, type TestLeague } from "../support/leagues";
import { ownNetwork } from "./network";
import { expectNoLeftoverStreamedCopy } from "../support/streaming";
import { testPassword } from "../../fixtures/passwords";

// The combined Leaderboard at / (#333), with the `accounts` toggle on, and
// grouped by league as on previews (`groupedLeaderboard`, #426): a section per
// league with its own ranks and a link to its Leaderboard, and for someone
// signed in but in no league, the invite code field above it. Someone in
// leagues sees only theirs (#476), and one league as its full Leaderboard. Other specs add
// leagues and players too, so this one finds its own sections by their unique
// names. Toggle off (one table with a League column) is unit-tested in
// tests/unit/combinedLeaderboardPage.test.tsx.

test.describe.configure({ mode: "serial" });

type Player = { id: number; name: string };

const PASSWORD = testPassword();
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Ada beat Bo. */
let league: TestLeague;
let players: [Player, Player];
/** Seven players: Cy beat each of the other six once. */
let big: TestLeague;
let cy: Player;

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

/** A browser signed in as a new account that joined these leagues with their invite codes. */
async function memberPage(browser: Browser, baseURL: string, viewport: { width: number; height: number }, ...leagues: TestLeague[]): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport, extraHTTPHeaders: ownNetwork() });
  const page = await context.newPage();
  const [first, ...rest] = leagues;
  await signUp(page.request, baseURL, "member", first.inviteCode);
  for (const other of rest) {
    const joined = await page.request.post("/backend/leagues/join", { data: { code: other.inviteCode }, headers: { Origin: baseURL } });
    expect(joined.status(), await joined.text()).toBe(200);
  }
  return page;
}

/** The visible page. Text queries go through it. */
const main = (page: Page) => page.getByRole("main");

/** A league's section on /. */
const sectionOf = (page: Page, of: TestLeague) => main(page).getByRole("region", { name: of.name });

/** A section's rows as [rank, player], in order. */
async function rowsOf(page: Page, of: TestLeague): Promise<string[][]> {
  const rows = sectionOf(page, of).getByRole("table").getByRole("row").filter({ hasNot: page.getByRole("columnheader") });
  await expect(rows.first()).toBeVisible();
  return Promise.all((await rows.all()).map(async (row) => [(await row.getByRole("cell").first().innerText()).trim(), await row.getByRole("link").first().innerText()]));
}

test.beforeAll(async ({ playwright }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL!;
  const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL, ...ownNetwork() } });
  const id = unique();
  const leagueWith = async (label: string) => {
    const created = await registerLeague(label);
    const admin = await signUp(api, baseURL, `${label}-admin`, created.inviteCode);
    await makeLeagueAdmin(admin.id, created.id);
    const post = async <T,>(path: string, data: unknown): Promise<T> => {
      const response = await api.post(`/backend/league/${created.id}${path}`, { data });
      expect(response.status(), await response.text()).toBe(201);
      return (await response.json()) as T;
    };
    return { created, post };
  };

  const small = await leagueWith("combined");
  league = small.created;
  players = [await small.post<Player>("/players", { name: `E2E Combined Ada ${id}` }), await small.post<Player>("/players", { name: `E2E Combined Bo ${id}` })];
  await small.post("/matches", { playerOneId: players[0].id, playerTwoId: players[1].id, winnerId: players[0].id, scores: [11, 4] });

  const seven = await leagueWith("combined-big");
  big = seven.created;
  cy = await seven.post<Player>("/players", { name: `E2E Combined Cy ${id}` });
  for (let i = 1; i <= 6; i++) {
    const rival = await seven.post<Player>("/players", { name: `E2E Combined Rival ${i} ${id}` });
    await seven.post("/matches", { playerOneId: cy.id, playerTwoId: rival.id, winnerId: cy.id, scores: [11, 6] });
  }
  await api.dispose();
});

test.describe("combined Leaderboard", () => {
  test("has a section per league with its own #1, linking to the league's Leaderboard", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeVisible();
    await expect(main(page).getByText("Ratings are per league, so ranks across leagues don't compare.")).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "League" })).toHaveCount(0);

    const [ada, bo] = players;
    expect(await rowsOf(page, league)).toEqual([
      ["1", ada.name],
      ["2", bo.name],
    ]);
    // Seven players: the top 5, Cy first, and the rest behind Show all.
    const bigRows = await rowsOf(page, big);
    expect(bigRows).toHaveLength(5);
    expect(bigRows[0]).toEqual(["1", cy.name]);
    await expect(sectionOf(page, big).getByRole("link", { name: "Show all 7 players" })).toHaveAttribute("href", `/league/${big.id}`);
    await expect(sectionOf(page, league).getByRole("link", { name: /^Show all/ })).toHaveCount(0);

    const section = sectionOf(page, league);
    await expect(section.getByRole("link", { name: ada.name, exact: true })).toHaveAttribute("href", `/league/${league.id}/players/insights?player=${ada.id}`);
    // Signed out: no join entry.
    await expect(page.getByRole("region", { name: "Join a league" })).toHaveCount(0);

    await section.getByRole("link", { name: league.name }).click();
    await expect(page).toHaveURL(`/league/${league.id}`);
    await expect(main(page).getByRole("link", { name: ada.name, exact: true })).toBeVisible();
  });

  test("the combined and a league's Leaderboard leave no hidden copy of the page", async ({ page }) => {
    // The account session loads while / is still streaming in (#386).
    await page.goto("/");
    await expect(page.locator("#content").getByRole("region", { name: league.name })).toBeVisible();
    await expectNoLeftoverStreamedCopy(page);

    await page.goto(`/league/${league.id}`);
    await expect(page.locator("#content #leaderboard-rankings")).toBeVisible();
    await expectNoLeftoverStreamedCopy(page);
  });

  test("on a phone each section has its own ranks, and the page passes axe", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForHydration(page);
    expect((await rowsOf(page, big))[0]).toEqual(["1", cy.name]);
    await expect(sectionOf(page, big).getByRole("link", { name: "Show all 7 players" })).toBeVisible();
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

  test("someone in one league sees its full Leaderboard, not the top 5", async ({ browser, baseURL }) => {
    const page = await memberPage(browser, baseURL!, { width: 1280, height: 900 }, big);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeVisible();
    await expect(page.getByTestId("league-name")).toHaveText(big.name);
    // All seven players in one table, no card with a Show all, no League column, nobody from other leagues.
    const rows = main(page).locator("#leaderboard-rankings").getByRole("row").filter({ hasNot: page.getByRole("columnheader") });
    await expect(rows).toHaveCount(7);
    await expect(rows.first()).toContainText(cy.name);
    await expect(main(page).getByRole("link", { name: /^Show all/ })).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "League" })).toHaveCount(0);
    await expect(sectionOf(page, league)).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Join a league" })).toHaveCount(0);
    await expectNoA11yViolations(page);
    await page.context().close();
  });

  test("the server's HTML already has only your league, before the browser loads anything", async ({ browser, baseURL }) => {
    const page = await memberPage(browser, baseURL!, { width: 1280, height: 900 }, big);
    const html = await (await page.context().request.get("/")).text();
    expect(html).toContain('data-testid="league-name"');
    expect(html).toContain('id="leaderboard-rankings"');
    expect(html).toContain(cy.name);
    // Another league's section, and the cards' Show all, aren't in the markup.
    expect(html).not.toContain(`league-${league.id}-heading`);
    expect(html).not.toContain(`league-${big.id}-heading`);
    // Signed out gets every league, as before.
    const visitorContext = await browser.newContext({ baseURL, extraHTTPHeaders: ownNetwork() });
    const visitorHtml = await (await visitorContext.request.get("/")).text();
    await visitorContext.close();
    expect(visitorHtml).toContain(`league-${league.id}-heading`);
    expect(visitorHtml).toContain(`league-${big.id}-heading`);
    await page.context().close();
  });

  test("someone in two leagues sees only those two, each a section", async ({ browser, baseURL }) => {
    const page = await memberPage(browser, baseURL!, { width: 1280, height: 900 }, league, big);
    await page.goto("/");
    await expect(sectionOf(page, league)).toBeVisible();
    await expect(sectionOf(page, big)).toBeVisible();
    // Other specs' leagues are left out: only the two sections have a league heading.
    await expect(main(page).locator("section[aria-labelledby^='league-']")).toHaveCount(2);
    await page.context().close();
  });

  test("on a phone one league's Leaderboard fits and passes axe", async ({ browser, baseURL }) => {
    const page = await memberPage(browser, baseURL!, { width: 390, height: 844 }, big);
    await page.goto("/");
    await expect(page.getByTestId("league-name")).toHaveText(big.name);
    await expect(main(page).locator("#leaderboard-rankings").getByRole("row").filter({ hasNot: page.getByRole("columnheader") })).toHaveCount(7);
    await expectNoA11yViolations(page);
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
