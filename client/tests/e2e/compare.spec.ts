import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";

// Reads the fixed league from support/rivalry.ts. Ada: 3-1, longest streak 2.
// Ben: 1-2, streak 1. Ada leads Ben 2-1 head to head.

/** The stat column headed by a player's name. */
const column = (page: Page, name: string) =>
  page.getByText(name, { exact: true }).locator("xpath=..").filter({ hasText: "Win rate" });

test.describe("compare players", () => {
  test("shows both players' stats side by side and their head-to-head record", async ({ page, rivalry }) => {
    const { ada, ben } = rivalry;
    await page.goto(`/players/compare?a=${ada.id}&b=${ben.id}`, { waitUntil: "networkidle" });

    await expect(page.getByRole("heading", { name: "Compare Players" })).toBeVisible();
    await expect(page.getByLabel("Head to head record: 2–1")).toBeVisible();

    const adaStats = column(page, ada.name);
    await expect(adaStats).toContainText(rivalry.elo("ada"));
    await expect(adaStats).toContainText("75.0%");
    await expect(adaStats).toContainText("3W – 1L");
    await expect(adaStats).toContainText("2W");

    const benStats = column(page, ben.name);
    await expect(benStats).toContainText(rivalry.elo("ben"));
    await expect(benStats).toContainText("33.3%");
    await expect(benStats).toContainText("1W – 2L");
    await expect(benStats).toContainText("1W");
  });

  test("a player without a streak shows a dash", async ({ page, rivalry }) => {
    await page.goto(`/players/compare?a=${rivalry.ada.id}&b=${rivalry.cy.id}`, { waitUntil: "networkidle" });

    await expect(page.getByLabel("Head to head record: 1–0")).toBeVisible();
    const cyStats = column(page, rivalry.cy.name);
    await expect(cyStats).toContainText("0.0%");
    await expect(cyStats).toContainText("0W – 1L");
    await expect(cyStats).toContainText("—");
  });

  test("players who never met show no head-to-head record", async ({ page, rivalry }) => {
    await page.goto(`/players/compare?a=${rivalry.ben.id}&b=${rivalry.cy.id}`, { waitUntil: "networkidle" });

    await expect(page.getByText("H2H", { exact: true })).toBeVisible();
    await expect(page.getByLabel(/Head to head record/)).toHaveCount(0);
  });

  test("picking both players in the selectors fills in the comparison", async ({ page, rivalry }) => {
    await page.goto("/players/compare", { waitUntil: "networkidle" });

    await page.getByRole("combobox", { name: "Player A" }).click();
    await page.keyboard.type(rivalry.ada.name);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`a=${rivalry.ada.id}`));
    await page.getByRole("combobox", { name: "Player B" }).click();
    await page.keyboard.type(rivalry.ben.name);
    await page.keyboard.press("Enter");

    await expect(column(page, rivalry.ada.name)).toContainText("3W – 1L");
    await expect(column(page, rivalry.ben.name)).toContainText("1W – 2L");
    await expect(page.getByLabel("Head to head record: 2–1")).toBeVisible();
  });
});
