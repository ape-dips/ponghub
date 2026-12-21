import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { replaceSeasons, restoreSeasons } from "./support/seasons";
import { activeMmr, displayedRating, listStoredMatches } from "./support/matches";
import { listPlayers } from "./support/api";

// Seasons have no UI to switch them: the maintainer flips the active season by
// editing the `seasons` key (docs/season-cutover.md). These tests do the same
// and check what a visitor sees on the leaderboard: the countdown, the winner
// badge for archived seasons, and the new season's rating scale. Global state,
// so serial; the original seasons are put back afterwards.
// Season ids here are far above the seed's, so players' stored ratings never match.

const DAY = 86_400_000;
const ARCHIVED = 901;
const CURRENT = 902;

let original: string | null = null;
test.afterEach(async () => {
  await restoreSeasons(original);
});

const rowFor = (page: Page, name: string) =>
  page.locator("#leaderboard-rankings tbody tr").filter({ has: page.locator("a", { hasText: name }) });

const ratingOf = async (page: Page, name: string) =>
  Number(await rowFor(page, name).locator('[data-name="rating"]').innerText());

const seed = async (...seasons: Parameters<typeof replaceSeasons>[0]) => {
  const previous = await replaceSeasons(seasons);
  original ??= previous;
};

test.describe("seasons on the leaderboard", () => {
  test("the active season's end date shows as a countdown", async ({ page, players, record }) => {
    await record(players[0], players[1], [11, 5]);
    await seed({ id: CURRENT, isActive: true, endDate: new Date(Date.now() + 10.5 * DAY).toISOString() });
    await page.goto("/");
    await expect(page.getByText(`Season ${CURRENT} · 10 days left`, { exact: true })).toBeVisible();
  });

  test("a season past its end date names its winner, linking to the Hall of Fame", async ({ page, players, record }) => {
    const [winner, other] = players;
    await record(winner, other, [11, 5]);
    await seed({ id: CURRENT, isActive: true, endDate: new Date(Date.now() - DAY).toISOString(), seasonWinnerId: winner.id });
    await page.goto("/");
    await expect(page.getByText(`Season ${CURRENT} complete · Winner: ${winner.name}`, { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: `Winner: ${winner.name}` })).toHaveAttribute("href", "/stats");
  });

  test("an archived season's winner wears a badge; the active season's does not", async ({ page, players, record }) => {
    const [champion, runnerUp] = players;
    await record(champion, runnerUp, [11, 5]);
    await seed(
      { id: ARCHIVED, isActive: false, name: "E2E Archive", seasonWinnerId: champion.id },
      { id: CURRENT, isActive: true },
    );
    await page.goto("/");

    await expect(rowFor(page, champion.name).getByText(`Season ${ARCHIVED} winner`)).toHaveCount(1);
    await expect(rowFor(page, runnerUp.name).getByText(/Season \d+ winner/)).toHaveCount(0);

    // The cutover flips the other way round: now the older season is the active one.
    await seed({ id: ARCHIVED, isActive: true, seasonWinnerId: champion.id }, { id: CURRENT, isActive: false });
    await page.goto("/");
    await expect(rowFor(page, champion.name).getByText(/Season \d+ winner/)).toHaveCount(0);
  });

  test("a new season's starting rating moves every rating by the same amount", async ({ page, players, record }) => {
    const [a, b, c] = players;
    await record(a, b, [11, 3]);
    await record(b, c, [11, 9]);
    await record(c, a, [12, 10]);
    await seed({ id: CURRENT, isActive: true, mmr: { initialRating: 400 } });
    await page.goto("/");
    const before = await Promise.all(players.slice(0, 3).map((p) => ratingOf(page, p.name)));

    await seed({ id: CURRENT, isActive: true, mmr: { initialRating: 1000 } });
    await page.goto("/");
    const after = await Promise.all(players.slice(0, 3).map((p) => ratingOf(page, p.name)));

    // Elo only depends on rating gaps, so a higher start shifts everyone by exactly 600.
    for (const [index, rating] of after.entries()) expect(Math.abs(rating - before[index] - 600)).toBeLessThanOrEqual(1);
    const mmr = await activeMmr(page.request);
    expect(mmr.initialRating).toBe(1000);
    const all = await listPlayers(page.request);
    const matches = await listStoredMatches(page.request);
    for (const [index, player] of players.slice(0, 3).entries()) {
      expect(after[index]).toBe(displayedRating(all, matches, mmr, player.id));
    }
  });
});
