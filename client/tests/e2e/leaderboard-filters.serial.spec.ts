import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { authHeaders, createPlayer, listPlayers, recordMatch } from "./support/api";
import { waitForHydration } from "./support/hydration";

// The Leaderboard's display settings (#311): hiding players keeps everyone
// else's rank and says how many are hidden. Serial because it adds two
// players, who play one match so they're in placement; both are removed again.

const created: string[] = [];

test.afterEach(async ({ request, token }) => {
  const mine = (await listPlayers(request)).filter((p) => created.includes(p.name));
  const matches = (await (await request.get("/backend/matches")).json()) as { id: number; playerIds: number[] }[];
  for (const match of matches.filter((m) => m.playerIds.some((id) => mine.some((p) => p.id === id)))) {
    await request.delete(`/backend/matches/${match.id}`, { headers: authHeaders(token) });
  }
  for (const player of mine) {
    await request.delete(`/backend/players/${player.id}`, { headers: authHeaders(token) });
  }
  created.length = 0;
});

/** Each row's player name and the rank it shows, in table order. */
const ranks = async (page: Page) =>
  new Map(
    await page.locator("#leaderboard-rankings tbody tr").evaluateAll((trs) =>
      trs.map((tr) => [tr.querySelector("td:nth-child(2) a")?.textContent ?? "", tr.querySelector("td")?.textContent ?? ""] as const),
    ),
  );

test.use({ viewport: { width: 1280, height: 800 } });

test("hiding players in placement keeps every other rank and says how many are hidden", async ({ page, request, token, context }) => {
  const stamp = Date.now().toString(36);
  const [a, b] = [`E2E Placement A ${stamp}`, `E2E Placement B ${stamp}`];
  created.push(a, b);
  const playerA = await createPlayer(request, token, a);
  const playerB = await createPlayer(request, token, b);
  await recordMatch(request, token, { winner: playerA, loser: playerB, scores: [11, 7] });

  await context.clearCookies();
  await page.goto("/?hidePlacement=false&hideInactive=false", { waitUntil: "domcontentloaded" });
  await waitForHydration(page);
  const before = await ranks(page);
  expect(before.has(a) && before.has(b)).toBe(true);
  await expect(page.getByText(/hidden$/)).toHaveCount(0);

  await page.getByRole("button", { name: "Leaderboard settings" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Hide players in placement" }).click();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/hidePlacement=true/);

  await expect(page.locator("#leaderboard-rankings").getByRole("link", { name: a, exact: true })).toHaveCount(0);
  const after = await ranks(page);
  const hidden = before.size - after.size;
  expect(hidden).toBeGreaterThanOrEqual(2);
  await expect(page.getByText(`${hidden} players hidden`, { exact: true })).toBeVisible();
  // Nobody is renumbered: each remaining player shows the rank they had.
  for (const [name, rank] of after) expect(rank, name).toBe(before.get(name));

  // Remembered on the next visit, and still announced there.
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByText(`${hidden} players hidden`, { exact: true })).toBeVisible();

  await waitForHydration(page);
  await page.getByRole("button", { name: "Show all", exact: true }).click();
  await expect(page).toHaveURL(/hidePlacement=false/);
  await expect(page.getByText(/players? hidden$/)).toHaveCount(0);
  await expect(page.locator("#leaderboard-rankings").getByRole("link", { name: a, exact: true })).toHaveCount(1);
});
