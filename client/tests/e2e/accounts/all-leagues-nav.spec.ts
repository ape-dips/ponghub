import type { Browser, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { signUpVerified } from "./email";
import { expectNoA11yViolations } from "../support/axe";
import { waitForHydration } from "../support/hydration";
import { registerLeague, type TestLeague } from "../support/leagues";
import { ownNetwork } from "./network";
import { testPassword } from "../../fixtures/passwords";

// On `/`, every league (#333), the nav and Record match follow the user's
// league instead of the legacy league's old URLs, someone in no league is sent
// to the invite code field, and phones name the scope (#339).

const PASSWORD = testPassword();
const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

let oslo: TestLeague;
let bergen: TestLeague;

test.beforeAll(async () => {
  oslo = await registerLeague("nav oslo");
  bergen = await registerLeague("nav bergen");
});

/** A browser signed in as a new account in `leagues` (none: in no league). */
async function signedIn(browser: Browser, baseURL: string, viewport: { width: number; height: number }, leagues: TestLeague[]): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport, extraHTTPHeaders: ownNetwork() });
  const page = await context.newPage();
  const id = unique();
  const [first, ...rest] = leagues;
  await signUpVerified(page.request, { email: `e2e-nav-${id}@example.com`, password: PASSWORD, name: `E2E Nav ${id}`, inviteCode: first?.inviteCode }, baseURL);
  for (const league of rest) {
    const joined = await page.request.post("/backend/leagues/join", { data: { code: league.inviteCode }, headers: { Origin: baseURL } });
    expect(joined.status(), await joined.text()).toBe(200);
  }
  return page;
}

// Signed in, the account UI renders once the client has loaded the session, so
// waiting for it (a league link, the switcher, the join field) waits for hydration too.
const mainNav = (page: Page) => page.getByRole("navigation", { name: "Main" }).filter({ visible: true });

test.describe("the nav on All leagues", () => {
  test("a member of one league follows History from / into their league", async ({ browser, baseURL }) => {
    const page = await signedIn(browser, baseURL!, DESKTOP, [oslo]);
    await page.goto("/");
    const history = mainNav(page).getByRole("link", { name: `History in ${oslo.name}` });
    await expect(history).toHaveAttribute("href", `/league/${oslo.id}/history`);
    await expect(page.getByRole("banner").getByRole("link", { name: `Record match in ${oslo.name}` })).toHaveAttribute(
      "href",
      `/league/${oslo.id}/match`,
    );
    // The Leaderboard stays All leagues.
    await expect(mainNav(page).getByRole("link", { name: "Leaderboard", exact: true })).toHaveAttribute("href", "/");

    await history.click();
    await expect(page).toHaveURL(`/league/${oslo.id}/history`);
    await page.context().close();
  });

  test("on a phone the tabs go to their league too", async ({ browser, baseURL }) => {
    const page = await signedIn(browser, baseURL!, PHONE, [oslo]);
    await page.goto("/");
    await mainNav(page).getByRole("link", { name: `History in ${oslo.name}` }).click();
    await expect(page).toHaveURL(`/league/${oslo.id}/history`);
    await page.context().close();
  });

  test("with several leagues, the nav from / goes to the one they were last in", async ({ browser, baseURL }) => {
    const page = await signedIn(browser, baseURL!, DESKTOP, [oslo, bergen]);
    await page.goto(`/league/${bergen.id}/history`);
    await page.getByRole("banner").getByRole("button", { name: `${bergen.name}: switch league` }).click();
    await page.getByRole("menuitem", { name: "All leagues" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(mainNav(page).getByRole("link", { name: `History in ${bergen.name}` })).toHaveAttribute("href", `/league/${bergen.id}/history`);
    await page.context().close();
  });

  test("signed out, / keeps the old URLs", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/");
    await waitForHydration(page);
    await expect(mainNav(page).getByRole("link", { name: "History", exact: true })).toHaveAttribute("href", "/history");
  });
});

test.describe("Record match in no league", () => {
  for (const [device, viewport] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
    test(`on ${device} it takes them to the invite code field, which says why`, async ({ browser, baseURL }) => {
      const page = await signedIn(browser, baseURL!, viewport, []);
      await page.goto("/");
        const join = page.getByRole("region", { name: "Join a league" });
      await expect(join).toBeVisible();
      const record = page.getByRole("link", { name: "Record match" }).filter({ visible: true });
      await expect(record).toHaveAccessibleDescription("You record matches in a league. Ask someone in one for its invite code.");
      await record.click();
      const code = join.getByLabel("Invite code");
      await expect(code).toBeFocused();
      await expect(code).toHaveAccessibleDescription("You record matches in a league. Ask someone in one for its invite code.");
      await expect(page).toHaveURL(/\/(#join-code)?$/);
      // Enter on the empty field asks for the code rather than calling it wrong.
      await code.press("Enter");
      await expect(join.getByText("Enter the invite code")).toBeVisible();
      await expect(code).toBeFocused();
      await expectNoA11yViolations(page);
      await page.context().close();
    });
  }
});

test.describe("the scope on a phone", () => {
  test("the header and title say All leagues on / and the league's name inside it", async ({ browser, baseURL }) => {
    const page = await signedIn(browser, baseURL!, { width: 320, height: 700 }, [oslo]);
    await page.goto("/");
    await expect(page).toHaveTitle("All leagues Leaderboard | PongHub");
    const switcher = page.getByRole("banner").getByRole("button", { name: "All leagues: switch league" });
    await expect(switcher.getByText("All leagues", { exact: true })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.goto(`/league/${oslo.id}`);
    await expect(page).toHaveTitle(`${oslo.name} Leaderboard | PongHub`);
    await expect(page.getByRole("banner").getByRole("button", { name: `${oslo.name}: switch league` }).getByText(oslo.name)).toBeVisible();
    await page.context().close();
  });
});
