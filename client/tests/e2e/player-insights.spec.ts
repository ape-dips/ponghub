import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";

// Reads the fixed league from support/rivalry.ts. Ada: 3 wins, 1 loss
// (W W L W), Ben: 1-2, Cy: 0-1, Dee: no matches.

/** One stat tile, found by its label. */
const stat = (page: Page, label: string): Locator => page.getByText(label, { exact: true }).locator("xpath=..");

const openInsights = async (page: Page, playerId: number) => {
  await page.goto(`/players/insights?player=${playerId}`, { waitUntil: "networkidle" });
};

test.describe("player insights", () => {
  test("a player's stats match the matches recorded for them", async ({ page, rivalry }) => {
    await openInsights(page, rivalry.ada.id);

    await expect(stat(page, "Current ELO")).toContainText(rivalry.elo("ada"));
    await expect(stat(page, "Win rate")).toContainText("75%");
    await expect(stat(page, "Win rate")).toContainText("Last 7d: 3-1");
    await expect(stat(page, "Longest streak")).toContainText("2");
  });

  test("a player with a losing record shows it", async ({ page, rivalry }) => {
    await openInsights(page, rivalry.ben.id);

    await expect(stat(page, "Current ELO")).toContainText(rivalry.elo("ben"));
    await expect(stat(page, "Win rate")).toContainText("33%");
    await expect(stat(page, "Win rate")).toContainText("Last 7d: 1-2");
    await expect(stat(page, "Longest streak")).toContainText("1");
    await expect(stat(page, "Longest streak")).toContainText("Single win");
  });

  test("a player who lost their only match has no streak", async ({ page, rivalry }) => {
    await openInsights(page, rivalry.cy.id);

    await expect(stat(page, "Win rate")).toContainText("0%");
    await expect(stat(page, "Longest streak")).toContainText("—");
    await expect(stat(page, "Longest streak")).toContainText("Log wins to build streak data.");
  });

  test("a player without matches starts at the initial rating with no rivalries", async ({ page, rivalry }) => {
    await openInsights(page, rivalry.dee.id);

    await expect(stat(page, "Current ELO")).toContainText(rivalry.elo("dee"));
    await expect(stat(page, "Win rate")).toContainText("No matches in past 7 days.");
    await expect(page.getByText("No head-to-head records yet.")).toBeVisible();
  });

  test("the head-to-head ledger lists each opponent with the win rate against them", async ({ page, rivalry }) => {
    await openInsights(page, rivalry.ada.id);

    const rows = page.locator("table").getByRole("row");
    await expect(rows).toHaveCount(3); // header + two opponents, best win rate first
    await expect(rows.nth(1)).toContainText(rivalry.cy.name);
    await expect(rows.nth(1)).toContainText("100%"); // Ada beat Cy once
    await expect(rows.nth(2)).toContainText(rivalry.ben.name);
    await expect(rows.nth(2)).toContainText("67%"); // Ada beat Ben twice in three
  });

  test("the ledger links each opponent to their full head-to-head page", async ({ page, rivalry }) => {
    await openInsights(page, rivalry.ada.id);

    await page.getByRole("link", { name: `View full head-to-head between you and ${rivalry.ben.name}` }).click();

    // /matchup renders on the server, and Next changes the URL only once that
    // arrives. With four agents building, that took longer than an expect's 10s
    // (#233), so wait for it as for any page load: up to the test's timeout.
    await page.waitForURL(`/matchup?a=${rivalry.ada.id}&b=${rivalry.ben.id}`);
    await expect(page).toHaveURL(`/matchup?a=${rivalry.ada.id}&b=${rivalry.ben.id}`);
    await expect(page.getByRole("heading", { name: "Head-to-Head" })).toBeVisible();
  });

  test("switching player in the selector replaces the stats", async ({ page, rivalry }) => {
    await openInsights(page, rivalry.dee.id);
    await expect(stat(page, "Win rate")).toContainText("No matches in past 7 days.");

    await page.getByRole("combobox", { name: "Player" }).click();
    await page.keyboard.type(rivalry.ada.name);
    await page.keyboard.press("Enter");

    await expect(stat(page, "Win rate")).toContainText("75%");
    await expect(stat(page, "Current ELO")).toContainText(rivalry.elo("ada"));
  });
});
