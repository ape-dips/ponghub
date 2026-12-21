import type { APIRequestContext } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { expectNoA11yViolations } from "../support/axe";
import { signUpVerified } from "./email";
import { finishLegacyMove, makeLeagueAdmin, registerLeague, undoLegacyMove, type TestLeague } from "../support/leagues";
import { testPassword } from "../../fixtures/passwords";

// After the legacy league moved to a normal league (#413's script), its old
// links open the same page in that league (#414). The move changes every legacy
// URL for the whole server, so this spec is serial and runs after the others,
// and puts the legacy league back when it's done. The league pages' axe checks
// live here too: they need the accounts toggle, so they can't join the main
// a11y spec, pa11y or the smoke test, which run with it off.

test.describe.configure({ mode: "serial" });

const PASSWORD = testPassword();
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

let api: APIRequestContext;
let league: TestLeague;
let playerName: string;

test.beforeAll(async ({ playwright }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL!;
  api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL } });

  // The league the legacy league moved to, with one player of its own.
  league = await registerLeague("moved");
  const id = unique();
  const admin = await signUpVerified(
    api,
    { email: `e2e-moved-${id}@example.com`, password: PASSWORD, name: `E2E Moved Admin ${id}`, inviteCode: league.inviteCode },
    baseURL,
  );
  await makeLeagueAdmin(admin.id, league.id);
  playerName = `E2E Moved Ada ${id}`;
  const created = await api.post(`/backend/league/${league.id}/players`, { data: { name: playerName } });
  expect(created.status(), await created.text()).toBe(201);

  await finishLegacyMove(league);
});

test.afterAll(async () => {
  await undoLegacyMove();
  await api?.dispose();
});

test("an old link answers 308 with the same page in the moved league", async ({ request }) => {
  const response = await request.get("/players?view=list", { maxRedirects: 0 });
  expect(response.status()).toBe(308);
  const location = new URL(response.headers().location, "http://localhost");
  expect(`${location.pathname}${location.search}`).toBe(`/league/${league.id}/players?view=list`);
});

test("an old link opens the moved league's page", async ({ page }) => {
  await page.goto("/players");
  await expect(page).toHaveURL(`/league/${league.id}/players`);
  await expect(page.getByRole("heading", { level: 1, name: "Players" })).toBeVisible();
  await expect(page.getByText(playerName).first()).toBeVisible();

  await page.goto("/league/legacy/history");
  await expect(page).toHaveURL(`/league/${league.id}/history`);
  await expect(page.getByRole("heading", { level: 1, name: "Match History" })).toBeVisible();
});

test("the moved league's pages pass axe", async ({ page }) => {
  for (const [path, heading] of [
    ["", "Leaderboard"],
    ["/history", "Match History"],
    ["/players", "Players"],
    ["/stats", "Hall of Fame"],
    ["/tournament", "Tournaments"],
  ]) {
    await page.goto(`/league/${league.id}${path}`);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expectNoA11yViolations(page);
  }
});
