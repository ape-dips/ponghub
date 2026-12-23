import type { BrowserContext, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { signUpVerified } from "./email";
import { expectNoA11yViolations } from "../support/axe";
import { waitForHydration } from "../support/hydration";
import { makeLeagueAdmin, registerLeague, type TestLeague } from "../support/leagues";
import { ownNetwork } from "./network";
import { testPassword } from "../../fixtures/passwords";
import { SHOW_ALL_COOKIE } from "@/lib/leaderboardShowAll";

// Your own row on the Leaderboard (#312), with the `accounts` toggle on: an
// account whose player is in the league sees that row tinted and marked "You",
// on a phone after the top 10 when it's further down. The member is last of 15:
// 14 players each beat them once.

test.describe.configure({ mode: "serial" });

const PASSWORD = testPassword();
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };

type Player = { id: number; name: string };

let league: TestLeague;
let memberName: string;
let memberContext: BrowserContext;

test.beforeAll(async ({ playwright, browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL!;
  const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL, ...ownNetwork() } });
  league = await registerLeague("yourrow");
  const id = unique();
  const admin = await signUpVerified(api, { name: `E2E Admin ${id}`, email: `e2e-yourrow-admin-${id}@example.com`, password: PASSWORD, inviteCode: league.inviteCode }, baseURL);
  await makeLeagueAdmin(admin.id, league.id);

  // Joining with the invite code makes the member a player with their name.
  memberName = `E2E Member ${id}`;
  memberContext = await browser.newContext({ baseURL, viewport: DESKTOP, extraHTTPHeaders: ownNetwork() });
  await signUpVerified(memberContext.request, { name: memberName, email: `e2e-yourrow-member-${id}@example.com`, password: PASSWORD, inviteCode: league.inviteCode }, baseURL);

  const players = (await (await api.get(`/backend/league/${league.id}/players`)).json()) as Player[];
  const member = players.find((p) => p.name === memberName)!;
  for (let i = 1; i <= 14; i++) {
    const created = await api.post(`/backend/league/${league.id}/players`, { data: { name: `E2E Rival ${i} ${id}` } });
    expect(created.status(), await created.text()).toBe(201);
    const rival = (await created.json()) as Player;
    const match = await api.post(`/backend/league/${league.id}/matches`, {
      data: { playerOneId: rival.id, playerTwoId: member.id, winnerId: rival.id, scores: [11, 4] },
    });
    expect(match.status(), await match.text()).toBe(201);
  }
  await api.dispose();
});

test.afterAll(async () => {
  await memberContext.close();
});

const table = (page: Page) => page.getByRole("main").getByRole("table");
const bodyRows = (page: Page) => table(page).getByRole("row").filter({ hasNot: page.getByRole("columnheader") });
const yourRow = (page: Page) => table(page).locator("tr[aria-current='true']");

/**
 * The league's Leaderboard once the table is in. Signed in, your row appears
 * when the session has loaded, so tests wait for it themselves; signed out,
 * the header's Sign in says the page is hydrated.
 */
async function openLeague(page: Page, viewport: { width: number; height: number }, signedIn = true) {
  await page.setViewportSize(viewport);
  await page.goto(`/league/${league.id}`);
  if (!signedIn) await waitForHydration(page);
  await expect(table(page)).toBeVisible();
}

test.describe("your own row", () => {
  test("is tinted and says You on a desktop", async () => {
    const page = await memberContext.newPage();
    await openLeague(page, DESKTOP);

    await expect(yourRow(page)).toHaveCount(1);
    await expect(bodyRows(page)).toHaveCount(15);
    await expect(yourRow(page)).toContainText(memberName);
    await expect(yourRow(page).getByText("You", { exact: true })).toBeVisible();
    await expect(yourRow(page).getByRole("cell").first()).toHaveText("15");
    await expectNoA11yViolations(page);
    await page.close();
  });

  test("shows after the top 10 on a phone, and Show all adds the rest", async () => {
    const page = await memberContext.newPage();
    await openLeague(page, PHONE);

    await expect(yourRow(page)).toHaveCount(1);
    await expect(bodyRows(page)).toHaveCount(11);
    await expect(bodyRows(page).last()).toHaveAttribute("aria-current", "true");
    await expect(bodyRows(page).last().getByRole("cell").first()).toHaveText("15");
    await expect(bodyRows(page).last().getByText("You", { exact: true })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "Show all 15 players" }).click();
    await expect(bodyRows(page)).toHaveCount(15);
    await expect(yourRow(page)).toHaveCount(1);
    await page.close();
  });

  test("is the account's row on All leagues, which is its one league's Leaderboard, on a phone too", async () => {
    // The earlier test saved Show all for this device (#427).
    await memberContext.clearCookies({ name: SHOW_ALL_COOKIE });
    const page = await memberContext.newPage();
    await page.setViewportSize(PHONE);
    await page.goto("/");
    // In one league (#476): its full Leaderboard, the top 10 and then you, #15, with Show all.
    await expect(page.getByTestId("league-name")).toHaveText(league.name);
    await expect(yourRow(page)).toHaveCount(1);
    await expect(bodyRows(page)).toHaveCount(11);
    await expect(bodyRows(page).last()).toHaveAttribute("aria-current", "true");
    await expect(bodyRows(page).last().getByRole("cell").first()).toHaveText("15");
    await expect(bodyRows(page).last().getByText("You", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Show all 15 players" }).click();
    await expect(bodyRows(page)).toHaveCount(15);
    await page.close();
  });

  test("shows nothing when signed out: no tint, no You, the top 10 only on a phone", async ({ page }) => {
    await openLeague(page, PHONE, false);

    await expect(bodyRows(page)).toHaveCount(10);
    await expect(table(page).locator("tr[aria-current]")).toHaveCount(0);
    await expect(table(page).getByText("You", { exact: true })).toHaveCount(0);
  });

  test("shows nothing for a signed-in account whose player is in another league", async ({ browser, baseURL }) => {
    const other = await registerLeague("yourrow-other");
    const id = unique();
    const context = await browser.newContext({ baseURL, viewport: PHONE, extraHTTPHeaders: ownNetwork() });
    await signUpVerified(context.request, { name: `E2E Elsewhere ${id}`, email: `e2e-yourrow-else-${id}@example.com`, password: PASSWORD, inviteCode: other.inviteCode }, baseURL!);
    const page = await context.newPage();
    // The header names the account once the session has loaded; the tab bar has no name to wait for, so look on a desktop first.
    await openLeague(page, DESKTOP);
    await expect(page.getByRole("banner").getByRole("button", { name: `E2E Elsewhere ${id}` })).toBeVisible();
    await page.setViewportSize(PHONE);

    await expect(bodyRows(page)).toHaveCount(10);
    await expect(table(page).locator("tr[aria-current]")).toHaveCount(0);
    await context.close();
  });
});
