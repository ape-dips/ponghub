import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";

// Reads the fixed league from support/rivalry.ts. Ada: 3-1, longest streak 2.
// Ben: 1-2, streak 1. Ada leads Ben 2-1 head to head.

/** One comparison row: player A's value, then player B's. */
const stat = (page: Page, label: string) =>
  page
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: label, exact: true }) })
    .getByRole("cell");

/** The column headings: player A, the stat names, player B. */
const players = (page: Page) => page.getByRole("columnheader");

test.describe("compare players", () => {
  test("shows both players' stats row by row and their head-to-head record", async ({ page, rivalry }) => {
    const { ada, ben } = rivalry;
    await page.goto(`/players/compare?a=${ada.id}&b=${ben.id}`, { waitUntil: "networkidle" });

    await expect(page.getByRole("heading", { name: "Compare Players", level: 1 })).toBeVisible();
    await expect(players(page)).toHaveText([ada.name, "Stat", ben.name]);
    await expect(stat(page, "Head-to-head")).toHaveText(["2", "1"]);
    await expect(stat(page, "ELO")).toHaveText([rivalry.elo("ada"), rivalry.elo("ben")]);
    await expect(stat(page, "Win rate")).toHaveText(["75%", "33%"]);
    await expect(stat(page, "Record")).toHaveText(["3W 1L", "1W 2L"]);
    await expect(stat(page, "Longest streak")).toHaveText(["2", "1"]);
  });

  test("a player without a streak shows a dash", async ({ page, rivalry }) => {
    await page.goto(`/players/compare?a=${rivalry.ada.id}&b=${rivalry.cy.id}`, { waitUntil: "networkidle" });

    await expect(players(page)).toHaveText([rivalry.ada.name, "Stat", rivalry.cy.name]);
    await expect(stat(page, "Head-to-head")).toHaveText(["1", "0"]);
    await expect(stat(page, "Win rate")).toHaveText(["75%", "0%"]);
    await expect(stat(page, "Record")).toHaveText(["3W 1L", "0W 1L"]);
    await expect(stat(page, "Longest streak")).toHaveText(["2", "—"]);
  });

  test("players who never met show no head-to-head record", async ({ page, rivalry }) => {
    await page.goto(`/players/compare?a=${rivalry.ben.id}&b=${rivalry.cy.id}`, { waitUntil: "networkidle" });

    await expect(stat(page, "Head-to-head")).toHaveText(["—", "—"]);
  });

  test("picking both players in the selectors fills in the comparison", async ({ page, rivalry }) => {
    await page.goto("/players/compare", { waitUntil: "networkidle" });
    await expect(page.getByText("Pick two players to compare.")).toBeVisible();

    await page.getByRole("combobox", { name: "Player A" }).click();
    await page.keyboard.type(rivalry.ada.name);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`a=${rivalry.ada.id}`));
    await expect(stat(page, "Record")).toHaveText(["3W 1L", "—"]);
    await page.getByRole("combobox", { name: "Player B" }).click();
    await page.keyboard.type(rivalry.ben.name);
    await page.keyboard.press("Enter");

    await expect(stat(page, "Record")).toHaveText(["3W 1L", "1W 2L"]);
    await expect(stat(page, "Head-to-head")).toHaveText(["2", "1"]);
  });
});
