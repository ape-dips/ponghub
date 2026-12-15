import { randomInt } from "node:crypto";
import type { APIRequestContext, Browser, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { AUTH_STORAGE_KEY } from "../support/api";
import { expectNoA11yViolations } from "../support/axe";
import { expectToast, watchToasts } from "../support/toasts";
import { makeLeagueAdmin, registerLeague, type TestLeague } from "../support/leagues";

// Writes by account from a league's pages, and the league switcher (#267), with
// the `accounts` toggle on. A member of a league records its matches with their
// account alone; the access code only writes in the legacy league.
//
// Serial, with two leagues and two accounts for the whole file. The accounts are
// made through the API, each from its own X-Real-IP, so they don't count
// against the 10 sign-ups an hour that the browser specs share.

test.describe.configure({ mode: "serial" });

type Player = { id: number; name: string };

const PASSWORD = "correct-horse-battery";
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const randomIp = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;

let baseURL: string;
let admin: APIRequestContext;
let member: APIRequestContext;
let memberName: string;
let leagueA: TestLeague;
let leagueB: TestLeague;
let playersA: [Player, Player];

const expectStatus = async (response: Awaited<ReturnType<APIRequestContext["post"]>>, status: number) =>
  expect(response.status(), `${response.url()}: ${await response.text()}`).toBe(status);

/** An API client with its own cookie jar, from its own IP. Origin: the account routes refuse cross-site requests. */
const client = async (playwright: { request: { newContext: (o: object) => Promise<APIRequestContext> } }) =>
  playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL, "X-Real-IP": randomIp() } });

/** Signs `api` up into `first` and joins it to the other leagues, with their invite codes. */
const signUp = async (api: APIRequestContext, label: string, first: TestLeague, ...others: TestLeague[]) => {
  const id = unique();
  const name = `E2E Writes ${label} ${id}`;
  const response = await api.post("/backend/auth/signup", {
    data: { email: `e2e-writes-${label}-${id}@example.com`, password: PASSWORD, name, inviteCode: first.inviteCode },
  });
  await expectStatus(response, 201);
  for (const league of others) {
    const join = await api.post("/backend/leagues/join", { data: { code: league.inviteCode } });
    expect(join.ok(), `join ${league.id}: ${await join.text()}`).toBe(true);
  }
  return { id: ((await response.json()) as { user: { id: string } }).user.id, name };
};

const addPlayer = async (league: TestLeague, name: string): Promise<Player> => {
  const response = await admin.post(`/backend/league/${league.id}/players`, { data: { name } });
  await expectStatus(response, 201);
  return (await response.json()) as Player;
};

/** A page signed in as the member, with their session cookie and nothing else. */
const memberPage = async (browser: Browser, viewport?: { width: number; height: number }) => {
  const context = await browser.newContext({ storageState: await member.storageState(), viewport });
  const page = await context.newPage();
  await watchToasts(page);
  return page;
};

const header = (page: Page) => page.getByRole("banner");
const switcher = (page: Page) => header(page).getByRole("button", { name: /switch league/ });
const matchForm = (page: Page) => page.locator('[data-name="match-form"]');

test.beforeAll(async ({ playwright }, testInfo) => {
  baseURL = testInfo.project.use.baseURL!;
  leagueA = await registerLeague("writes-a");
  leagueB = await registerLeague("writes-b");

  // An admin of both leagues, to set up their players.
  admin = await client(playwright);
  const adminUser = await signUp(admin, "admin", leagueA, leagueB);
  await makeLeagueAdmin(adminUser.id, leagueA.id);
  await makeLeagueAdmin(adminUser.id, leagueB.id);
  const id = unique();
  playersA = [await addPlayer(leagueA, `E2E Writes Ada ${id}`), await addPlayer(leagueA, `E2E Writes Bo ${id}`)];
  await addPlayer(leagueB, `E2E Writes Cy ${id}`);

  // A plain member of both leagues.
  member = await client(playwright);
  memberName = (await signUp(member, "member", leagueA, leagueB)).name;
});

test.afterAll(async () => {
  await admin?.dispose();
  await member?.dispose();
});

test.describe("writes by account", () => {
  test("a league's member records a match from its pages with their account alone", async ({ browser }) => {
    const page = await memberPage(browser);
    await page.goto(`/league/${leagueA.id}/match`, { waitUntil: "networkidle" });
    await expect(header(page).getByRole("button", { name: memberName })).toBeVisible();

    const [ada, bo] = playersA;
    await matchForm(page).getByRole("combobox").first().click();
    await page.keyboard.type(ada.name);
    await page.keyboard.press("Enter");
    await page.keyboard.type(bo.name);
    await page.keyboard.press("Enter");
    await page.getByRole("textbox", { name: "Player one score" }).fill("11");
    await page.getByRole("textbox", { name: "Player two score" }).fill("7");
    const posted = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/matches"));
    await page.getByRole("button", { name: "Record result" }).click();
    const response = await posted;

    expect(new URL(response.url()).pathname).toBe(`/backend/league/${leagueA.id}/matches`);
    expect(response.status()).toBe(201);
    // The session cookie, not the access code: there is none on this device.
    expect(response.request().headers()["x-ponghub-token"]).toBeUndefined();
    expect(await page.evaluate((key) => window.localStorage.getItem(key), AUTH_STORAGE_KEY)).toBeNull();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const { id } = (await response.json()) as { id: number };
    const stored = (await (await member.get(`/backend/league/${leagueA.id}/matches`)).json()) as { id: number; winnerId: number; scores: number[] }[];
    expect(stored.find((m) => m.id === id)).toMatchObject({ winnerId: ada.id, scores: [11, 7] });
    await page.context().close();
  });

  test("a member without the role sees which role it takes, not a code prompt", async ({ browser }) => {
    const page = await memberPage(browser);
    const writes: string[] = [];
    page.on("request", (r) => {
      if (r.method() !== "GET") writes.push(r.url());
    });
    await page.goto(`/league/${leagueA.id}/players`, { waitUntil: "networkidle" });
    await page.getByLabel("Add a new player").fill(`E2E Writes Refused ${unique()}`);
    await page.getByRole("button", { name: "Add player" }).click();

    await expectToast(page, "Only league admins can do that");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(writes.filter((url) => new URL(url).pathname.endsWith("/players"))).toEqual([]);
    await page.context().close();
  });

  test("signed out, a league's page asks for an account, not the access code", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`/league/${leagueA.id}/players`, { waitUntil: "networkidle" });
    await page.getByLabel("Add a new player").fill(`E2E Writes Signed Out ${unique()}`);
    await page.getByRole("button", { name: "Add player" }).click();

    const dialog = page.getByRole("dialog", { name: "Sign in" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Email")).toBeVisible();
    await expect(dialog.getByRole("tab", { name: "Access code" })).toHaveCount(0);
    await context.close();
  });
});

test.describe("league switcher", () => {
  test("switches leagues with the keyboard, keeping the page and marking the current league", async ({ browser }) => {
    const page = await memberPage(browser, { width: 1280, height: 800 });
    await page.goto(`/league/${leagueA.id}/history`, { waitUntil: "networkidle" });
    await expect(switcher(page)).toHaveAccessibleName(`${leagueA.name}: switch league`);

    // Tab to it from the logo.
    await header(page).getByRole("link", { name: "PongHub home" }).focus();
    for (let i = 0; i < 20 && !(await switcher(page).evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    await expect(switcher(page)).toBeFocused();

    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: leagueA.name })).toHaveAttribute("aria-current", "page");
    await expect(menu.getByRole("menuitem", { name: leagueB.name })).not.toHaveAttribute("aria-current", "page");
    await expect(menu.getByRole("menuitem", { name: leagueA.name })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: leagueB.name })).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(`/league/${leagueB.id}/history`);
    await expect(page.getByRole("heading", { level: 1, name: "Match History" })).toBeVisible();
    await expect(switcher(page)).toHaveAccessibleName(`${leagueB.name}: switch league`);

    // Escape closes it and gives focus back to the trigger.
    await switcher(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(switcher(page)).toBeFocused();
    await page.context().close();
  });

  test("drops the query, whose player ids are per league, and isn't shown signed out", async ({ browser }) => {
    const page = await memberPage(browser, { width: 1280, height: 800 });
    await page.goto(`/league/${leagueB.id}/players/insights?player=1`, { waitUntil: "networkidle" });
    await switcher(page).click();
    await expect(page.getByRole("menuitem", { name: leagueA.name })).toHaveAttribute("href", `/league/${leagueA.id}/players/insights`);
    await page.context().close();

    const signedOut = await (await browser.newContext()).newPage();
    await signedOut.goto(`/league/${leagueA.id}/history`, { waitUntil: "networkidle" });
    await expect(header(signedOut).getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
    await expect(switcher(signedOut)).toHaveCount(0);
    await signedOut.context().close();
  });
});

for (const { name, size } of [
  { name: "desktop", size: { width: 1280, height: 800 } },
  { name: "mobile", size: { width: 375, height: 700 } },
]) {
  test(`a11y (${name}): the league switcher open`, async ({ browser }) => {
    const page = await memberPage(browser, size);
    await page.goto(`/league/${leagueA.id}`, { waitUntil: "networkidle" });
    await switcher(page).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await expectNoA11yViolations(page);
    await page.context().close();
  });
}
