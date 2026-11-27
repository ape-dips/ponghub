import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { listPlayers } from "./support/api";
import { activeMmr, displayedRating, listStoredMatches, record as recordOf } from "./support/matches";

// Per-player stats on /players/insights. Players keep their matches from earlier
// tests and runs, so expectations are computed from everything stored for that
// player (see support/matches.ts), and each test checks the page again after
// recording more. Serial because of #140 (see history.serial.spec.ts).

const stat = (page: Page, label: string) =>
  page.getByText(label, { exact: true }).locator("xpath=following-sibling::p[1]");

const percent = new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });

const expectStatsFor = async (page: Page, playerId: number) => {
  const [all, matches, mmr] = await Promise.all([
    listPlayers(page.request),
    listStoredMatches(page.request),
    activeMmr(page.request),
  ]);
  const { wins, played } = recordOf(matches, playerId);
  await page.goto(`/players/insights?player=${playerId}`);
  await expect(stat(page, "Current ELO")).toHaveText(displayedRating(all, matches, mmr, playerId).toLocaleString("en-US"));
  await expect(stat(page, "Win rate")).toHaveText(percent.format(wins / played));
};

test.describe("player stats", () => {
  test("ELO and win rate follow each recorded result", async ({ page, players, record }) => {
    const [a, b] = players;
    await record(a, b, [11, 2]);
    await expectStatsFor(page, a.id);
    await expectStatsFor(page, b.id);

    await record(b, a, [12, 10]);
    await expectStatsFor(page, a.id);
    await expectStatsFor(page, b.id);

    await record(a, b, [11, 9]);
    await expectStatsFor(page, a.id);
    await expectStatsFor(page, b.id);
  });
});
