import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import type { GlobalStats } from "@/lib/globalStats";

// Hall of Fame: each record's holder links to their Insights (#435). Serial, like
// stats.serial.spec.ts: the holders come from the whole history, so no other writer may run.

const card = (page: Page, label: string) => page.getByRole("article", { name: label, exact: true });
const insights = (id: number) => `/players/insights?player=${id}`;

test.describe("Hall of Fame links", () => {
  test("every record holder, both players of the head-to-head included, links to their Insights", async ({ page, players, record }) => {
    await record(players[0], players[1], [11, 4]);
    const stats = (await (await page.request.get("/backend/stats")).json()) as GlobalStats;
    await page.goto("/stats");

    const holders: Array<[string, string, number]> = [
      ["Highest ELO", stats.highestEloEver!.playerName, stats.highestEloEver!.playerId],
      ["Biggest single gain", stats.biggestSingleGain!.playerName, stats.biggestSingleGain!.playerId],
      ["Most lopsided win", stats.mostLopsidedWin!.winnerName, stats.mostLopsidedWin!.winnerId],
      ["Longest win streak", stats.longestWinStreak!.playerName, stats.longestWinStreak!.playerId],
      ["Most played head-to-head", stats.mostPlayedMatchup!.playerOneName, stats.mostPlayedMatchup!.playerOneId],
      ["Most played head-to-head", stats.mostPlayedMatchup!.playerTwoName, stats.mostPlayedMatchup!.playerTwoId],
      ["Most active player", stats.mostActivePlayer!.playerName, stats.mostActivePlayer!.playerId],
    ];
    for (const [label, name, id] of holders) {
      await expect(card(page, label).getByRole("link", { name, exact: true }), `${label}: ${name}`).toHaveAttribute("href", insights(id));
    }
    // The opponent in a "vs" detail is plain text, not a record holder.
    await expect(card(page, "Most lopsided win").getByRole("link")).toHaveCount(1);
  });

  test("a link opens that player's Insights", async ({ page, players, record }) => {
    await record(players[0], players[1], [11, 4]);
    const stats = (await (await page.request.get("/backend/stats")).json()) as GlobalStats;
    await page.goto("/stats");
    await card(page, "Most active player").getByRole("link", { name: stats.mostActivePlayer!.playerName, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/players/insights\\?player=${stats.mostActivePlayer!.playerId}$`));
  });

  test("a link has a visible focus ring and is 44px tall on a phone", async ({ page, players, record }) => {
    await record(players[0], players[1], [11, 4]);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/stats");
    const link = card(page, "Highest ELO").getByRole("link");
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await link.focus();
    await expect(link).toHaveCSS("box-shadow", /rgb/);
  });
});
