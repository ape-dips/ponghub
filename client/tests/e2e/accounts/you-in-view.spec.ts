import type { BrowserContext, Locator, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { signUpVerified } from "./email";
import { expectNoA11yViolations } from "../support/axe";
import { waitForHydration } from "../support/hydration";
import { makeLeagueAdmin, registerLeague, type TestLeague } from "../support/leagues";
import { ownNetwork } from "./network";
import { testPassword } from "../../fixtures/passwords";
import { SHOW_ALL_COOKIE } from "@/lib/leaderboardShowAll";

// Keeping "you" in view on the Leaderboard (#410), with the `accounts` toggle
// on: your row pinned as a bar while it's off-screen, and what the match you
// just recorded did. The member beat 24 rivals an hour ago, so they're first of
// 25 and their last match is too old for the note until they record one.

test.describe.configure({ mode: "serial" });

const PASSWORD = testPassword();
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };
const RIVALS = 24;

type Player = { id: number; name: string };

let league: TestLeague;
let memberName: string;
let memberContext: BrowserContext;
const rivals: Player[] = [];

test.beforeAll(async ({ playwright, browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL!;
  const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL, ...ownNetwork() } });
  league = await registerLeague("inview");
  const id = unique();
  const admin = await signUpVerified(api, { name: `E2E Admin ${id}`, email: `e2e-inview-admin-${id}@example.com`, password: PASSWORD, inviteCode: league.inviteCode }, baseURL);
  await makeLeagueAdmin(admin.id, league.id);

  memberName = `E2E Member ${id}`;
  memberContext = await browser.newContext({ baseURL, viewport: DESKTOP, extraHTTPHeaders: ownNetwork() });
  await signUpVerified(memberContext.request, { name: memberName, email: `e2e-inview-member-${id}@example.com`, password: PASSWORD, inviteCode: league.inviteCode }, baseURL);

  const players = (await (await api.get(`/backend/league/${league.id}/players`)).json()) as Player[];
  const member = players.find((p) => p.name === memberName)!;
  const hourAgo = Date.now() - 60 * 60_000;
  for (let i = 1; i <= RIVALS; i++) {
    const created = await api.post(`/backend/league/${league.id}/players`, { data: { name: `E2E Rival ${i} ${id}` } });
    expect(created.status(), await created.text()).toBe(201);
    const rival = (await created.json()) as Player;
    rivals.push(rival);
    const match = await api.post(`/backend/league/${league.id}/matches`, {
      data: { playerOneId: member.id, playerTwoId: rival.id, winnerId: member.id, scores: [11, 4], playedAt: new Date(hourAgo + i * 1000).toISOString() },
    });
    expect(match.status(), await match.text()).toBe(201);
  }
  await api.dispose();
});

test.afterAll(async () => {
  await memberContext.close();
});

// The tests share one signed-in context, so the remembered "Show all" (#427)
// would carry over from one test to the next: each starts from the top 10.
test.beforeEach(async () => {
  await memberContext.clearCookies({ name: SHOW_ALL_COOKIE });
});

const table = (page: Page) => page.getByRole("main").getByRole("table");
const bodyRows = (page: Page) => table(page).getByRole("row").filter({ hasNot: page.getByRole("columnheader") });
const yourRow = (page: Page) => table(page).locator("tr[aria-current='true']");
const bar = (page: Page) => page.getByRole("link", { name: /^You #/ });
const note = (page: Page) => page.getByRole("main").getByRole("status").filter({ hasText: "Last match" });
const ratingOf = async (row: Locator) => Number(await row.locator("[data-name='rating']").textContent());

/** The league's Leaderboard once your row is in: it appears when the session has loaded. */
async function openLeague(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await page.goto(`/league/${league.id}`);
  await expect(yourRow(page)).toHaveCount(1);
}

/** Scrolls the table so the 4th row is at the top: yours (first) is above, and the table runs on below the bar. */
async function scrollPastYourRow(page: Page) {
  await bodyRows(page).nth(3).evaluate((row) => row.scrollIntoView({ block: "start" }));
  await expect(yourRow(page)).not.toBeInViewport();
}

test.describe("your row as a bar", () => {
  test("on a phone: no bar while your row is on screen; scrolled past it, the bar shows your rank and ELO and takes you back", async () => {
    const page = await memberContext.newPage();
    await openLeague(page, PHONE);
    await expect(yourRow(page)).toBeInViewport();
    await expect(bar(page)).toHaveCount(0);

    await page.getByRole("button", { name: `Show all ${RIVALS + 1} players` }).click();
    await scrollPastYourRow(page);
    const rating = await ratingOf(yourRow(page));
    await expect(bar(page)).toBeVisible();
    await expect(bar(page)).toHaveAccessibleName(`You #1 ${rating} ELO`);
    await expect(bar(page)).toHaveAttribute("href", "#leaderboard-you");

    // Above the tab bar, never under it.
    const barBox = (await bar(page).boundingBox())!;
    const tabBarBox = (await page.locator("[data-tab-bar]").boundingBox())!;
    expect(barBox.y + barBox.height).toBeLessThanOrEqual(tabBarBox.y);
    expect(barBox.height).toBeGreaterThanOrEqual(44);
    await expectNoA11yViolations(page);

    await bar(page).click();
    await expect(yourRow(page)).toBeInViewport();
    await expect(bar(page)).toHaveCount(0);
    await page.close();
  });

  test("on a desktop too", async () => {
    const page = await memberContext.newPage();
    await openLeague(page, DESKTOP);
    await expect(bar(page)).toHaveCount(0);

    await scrollPastYourRow(page);
    await expect(bar(page)).toHaveAccessibleName(`You #1 ${await ratingOf(yourRow(page))} ELO`);
    await bar(page).click();
    await expect(yourRow(page)).toBeInViewport();
    await expect(bar(page)).toHaveCount(0);
    await page.close();
  });

  test("goes once the table ends above it, so it never covers what comes after", async () => {
    const page = await memberContext.newPage();
    await openLeague(page, PHONE);
    await page.getByRole("button", { name: `Show all ${RIVALS + 1} players` }).click();
    await scrollPastYourRow(page);
    await expect(bar(page)).toBeVisible();

    await page.getByRole("button", { name: "Show top 10" }).evaluate((button) => button.scrollIntoView({ block: "center" }));
    await expect(bar(page)).toHaveCount(0);
    await page.close();
  });

  test("shows nothing when signed out", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto(`/league/${league.id}`);
    await waitForHydration(page);
    await page.getByRole("button", { name: `Show all ${RIVALS + 1} players` }).click();
    await bodyRows(page).nth(3).evaluate((row) => row.scrollIntoView({ block: "start" }));

    await expect(table(page).locator("tr[aria-current]")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^You/ })).toHaveCount(0);
    await expect(page.getByText("Last match")).toHaveCount(0);
  });
});

test.describe("what your match did", () => {
  test("no note while your last match is older than 10 minutes", async () => {
    const page = await memberContext.newPage();
    await openLeague(page, DESKTOP);
    await expect(note(page)).toHaveCount(0);
    await page.close();
  });

  test("recording a match shows your ELO change and new rank at the top, then fades", async () => {
    const page = await memberContext.newPage();
    await openLeague(page, DESKTOP);
    const before = await ratingOf(yourRow(page));

    // Record a loss to the last rival, the way a player does: the Record Match page.
    await page.goto(`/league/${league.id}/match`, { waitUntil: "networkidle" });
    await expect(page.getByRole("banner").getByRole("button", { name: memberName })).toBeVisible();
    const form = page.getByRole("main");
    await form.getByRole("combobox").first().click();
    await page.keyboard.type(rivals.at(-1)!.name);
    await page.keyboard.press("Enter");
    await page.keyboard.type(memberName);
    await page.keyboard.press("Enter");
    await page.getByRole("textbox", { name: "Player one score" }).fill("11");
    await page.getByRole("textbox", { name: "Player two score" }).fill("7");
    const posted = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/matches"));
    await page.getByRole("button", { name: "Record result" }).click();
    expect((await posted).status()).toBe(201);

    // The clock is under the test's control from here, so 10 minutes pass on demand.
    await page.clock.install();
    await openLeague(page, DESKTOP);
    const after = await ratingOf(yourRow(page));
    const rank = (await yourRow(page).getByRole("cell").first().textContent())!.trim();
    expect(after).toBeLessThan(before);
    // A real minus sign (U+2212), as on the Record Match page.
    await expect(note(page)).toHaveText(`Last match −${before - after}, now #${rank}`);
    await expect(note(page)).toBeInViewport();
    await expectNoA11yViolations(page);
    // It fades, except with reduced motion.
    const transition = () => note(page).evaluate((el) => getComputedStyle(el).transitionProperty);
    expect(await transition()).toBe("opacity");
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await transition()).toBe("none");

    // The clock belongs to the context: every later page of this account sees these 10 minutes gone.
    await page.clock.fastForward("10:00");
    await expect(note(page)).toHaveCount(0);
    await page.close();
  });
});
