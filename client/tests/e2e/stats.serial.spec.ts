import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { listStoredMatches } from "./support/matches";
import type { GlobalStats } from "@/lib/globalStats";

// The Hall of Fame (/stats) is global: every player's matches feed it. These
// tests run serial, with no other writer, so its numbers can be checked exactly.

const card = (page: Page, label: string) => page.getByRole("article", { name: label, exact: true });

const apiStats = async (page: Page) => (await (await page.request.get("/backend/stats")).json()) as GlobalStats;

test.describe("Hall of Fame", () => {
  test("shows every record from the stored matches, spelled out for the reader", async ({ page, players, record }) => {
    await record(players[0], players[1], [11, 4]);
    const stats = await apiStats(page);
    await page.goto("/stats");

    await expect(page.getByRole("heading", { level: 1, name: "Hall of Fame" })).toBeVisible();
    // No page description (design rubric �1.2): the heading stands alone.
    await expect(page.getByText("All-time records from match history.")).toHaveCount(0);
    const expected: Array<[string, string, string]> = [
      ["Highest ELO", `${Math.round(stats.highestEloEver!.elo)}`, stats.highestEloEver!.playerName],
      [
        "Biggest single gain",
        `+${Math.round(stats.biggestSingleGain!.gain)} vs ${stats.biggestSingleGain!.opponentName}`,
        stats.biggestSingleGain!.playerName,
      ],
      [
        "Most lopsided win",
        `${stats.mostLopsidedWin!.score} vs ${stats.mostLopsidedWin!.loserName}`,
        stats.mostLopsidedWin!.winnerName,
      ],
      ["Longest win streak", `${stats.longestWinStreak!.count} in a row`, stats.longestWinStreak!.playerName],
      [
        "Most played head-to-head",
        `${stats.mostPlayedMatchup!.count} matches`,
        `${stats.mostPlayedMatchup!.playerOneName} vs ${stats.mostPlayedMatchup!.playerTwoName}`,
      ],
      ["Most active player", `${stats.mostActivePlayer!.matchCount} matches`, stats.mostActivePlayer!.playerName],
    ];
    for (const [label, value, name] of expected) {
      await expect(card(page, label)).toContainText(value);
      await expect(card(page, label)).toContainText(name);
    }
    const upsets = stats.mostUpsets;
    await expect(card(page, "Most upsets")).toContainText(
      upsets ? `${upsets.upsetCount} upset${upsets.upsetCount === 1 ? "" : "s"}` : "No record yet.",
    );
    await expect(page.getByText("No record yet.")).toHaveCount(upsets ? 0 : 1);
  });

  test("a more lopsided win takes over 'Most lopsided win'", async ({ page, players, record }) => {
    const [winner, loser] = players;
    const matches = await listStoredMatches(page.request);
    const widest = Math.max(0, ...matches.map((m) => Math.abs(m.scores[0] - m.scores[1])));
    const winningScore = Math.max(11, widest + 1);
    await page.goto("/stats");
    const lopsided = card(page, "Most lopsided win");
    await expect(lopsided).not.toContainText(`${winningScore}–0 vs ${loser.name}`);

    await record(winner, loser, [winningScore, 0]);
    await page.goto("/stats");

    await expect(lopsided).toContainText(`${winningScore}–0 vs ${loser.name}`);
    await expect(lopsided).toContainText(winner.name);
  });
});
