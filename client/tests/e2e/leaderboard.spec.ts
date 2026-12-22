import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import { waitForHydration } from "./support/hydration";
import { expectNoLeftoverStreamedCopy } from "./support/streaming";

// The Leaderboard's layout (#311): the top 10 on phones, recent matches
// beside the table from lg, and sortable headers. Read-only: it never writes,
// so other workers' matches can only add rows, never break what's checked.

const bodyRows = (page: Page) => page.locator("#leaderboard-rankings tbody tr");

const open = async (page: Page) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForHydration(page);
};

test.describe("Leaderboard on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("shows the top 10 until Show all, then every player", async ({ page }) => {
    await open(page);
    const total = await bodyRows(page).count();
    // The seed and the e2e players make far more than 10.
    expect(total).toBeGreaterThan(10);
    await expect(bodyRows(page).filter({ visible: true })).toHaveCount(10);

    await page.getByRole("button", { name: `Show all ${total} players` }).click();
    await expect(bodyRows(page).filter({ visible: true })).toHaveCount(total);
    await page.getByRole("button", { name: "Show top 10" }).click();
    await expect(bodyRows(page).filter({ visible: true })).toHaveCount(10);
  });

  test("remembers Show all on this device, rendered open by the server", async ({ page }) => {
    await open(page);
    const total = await bodyRows(page).count();
    await page.getByRole("button", { name: `Show all ${total} players` }).click();
    await expect(bodyRows(page).filter({ visible: true })).toHaveCount(total);

    // Still open after a reload, without waiting for the page to hydrate: no jump from 10 rows to all.
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(bodyRows(page).filter({ visible: true })).toHaveCount(total);
    await expect(page.getByRole("button", { name: "Show top 10" })).toHaveAttribute("aria-expanded", "true");

    await waitForHydration(page);
    await page.getByRole("button", { name: "Show top 10" }).click();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(bodyRows(page).filter({ visible: true })).toHaveCount(10);
    await expect(page.getByRole("button", { name: `Show all ${total} players` })).toHaveAttribute("aria-expanded", "false");
  });

  test("opens Recent activity right after the top 10", async ({ page }) => {
    await open(page);
    const activity = page.getByRole("button", { name: "Recent activity" });
    await expect(activity).toHaveAttribute("aria-expanded", "true");
    const showAll = await page.getByRole("button", { name: /^Show all \d+ players$/ }).boundingBox();
    const panel = await activity.boundingBox();
    expect(panel!.y).toBeGreaterThan(showAll!.y);
    // Under one screen of scrolling below the button, not after every player.
    expect(panel!.y - showAll!.y).toBeLessThan(200);
  });

  test("names each player's tier and says what the arrows mean", async ({ page }) => {
    await open(page);
    await expect(bodyRows(page).first().locator("p")).toContainText(/(Iron|Bronze|Silver|Gold|Platinum|Diamond|Master|Mythic)$/);
    await expect(page.getByText("ELO change in the last 7 days")).toBeVisible();
  });
});

test.describe("Leaderboard on desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("puts Recent activity and the last 7 days beside the table, open", async ({ page }) => {
    await open(page);
    const table = await page.locator("#leaderboard-rankings").boundingBox();
    for (const name of ["Recent activity", "Last 7 days"]) {
      const panel = page.getByRole("button", { name });
      await expect(panel).toHaveAttribute("aria-expanded", "true");
      const box = await panel.boundingBox();
      expect(box!.x).toBeGreaterThan(table!.x + table!.width);
      expect(box!.y).toBeLessThan(table!.y + table!.height);
    }
  });

  test("sorts by a column header and says so to screen readers", async ({ page }) => {
    await open(page);
    const elo = page.getByRole("columnheader", { name: "ELO" });
    await expect(elo).toHaveAttribute("aria-sort", "descending");

    await page.getByRole("button", { name: "Win rate" }).click();
    await expect(page.getByRole("columnheader", { name: "Win rate" })).toHaveAttribute("aria-sort", "descending");
    await expect(elo).not.toHaveAttribute("aria-sort");
    const rates = (await bodyRows(page).locator("td:nth-child(4)").allInnerTexts()).map((t) => Number.parseInt(t, 10));
    expect(rates).toEqual([...rates].sort((a, b) => b - a));

    await page.getByRole("button", { name: "Win rate" }).press("Enter");
    await expect(page.getByRole("columnheader", { name: "Win rate" })).toHaveAttribute("aria-sort", "ascending");
  });

  test("links to how ratings work", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("link", { name: "How ratings work (on GitHub)" })).toHaveAttribute(
      "href",
      /docs\/how-it-works\.md#elo-ratings$/,
    );
  });
});

test.describe("Leaderboard streaming", () => {
  test("leaves no hidden copy of the page once it has loaded", async ({ page }) => {
    await open(page);
    // The table inside the shell: a revealed boundary drops React's hidden segment as it shows this.
    await expect(page.locator("#content #leaderboard-rankings")).toBeVisible();
    await expectNoLeftoverStreamedCopy(page);
  });
});
