import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";

/** The rows of the "Match history" card. */
const history = (page: Page) =>
  page.getByRole("heading", { name: "Match history" }).locator("xpath=../..").getByRole("listitem");

// Reads the fixed league from support/rivalry.ts. Ada beat Ben 11-7, lost 9-11
// and beat him again 11-8; she also beat Cy 11-5.

test.describe("matchup page", () => {
  test("shows the head-to-head score and every match between two players, newest first", async ({
    page,
    rivalry,
  }) => {
    const { ada, ben } = rivalry;
    await page.goto(`/matchup?a=${ada.id}&b=${ben.id}`, { waitUntil: "networkidle" });

    await expect(page).toHaveTitle(`${ada.name} vs ${ben.name} | PongHub`);
    await expect(page.getByRole("heading", { name: "Head-to-Head", level: 1 })).toBeVisible();
    await expect(page.getByText("2–1", { exact: true })).toBeVisible();
    await expect(page.getByText("3 matches played")).toBeVisible();

    const matches = history(page);
    await expect(matches).toHaveCount(3);
    await expect(matches.nth(0)).toContainText(`${ada.name}11–8${ben.name}`);
    await expect(matches.nth(1)).toContainText(`${ben.name}11–9${ada.name}`);
    await expect(matches.nth(2)).toContainText(`${ada.name}11–7${ben.name}`);
  });

  test("swapping the players swaps the score", async ({ page, rivalry }) => {
    const { ada, ben } = rivalry;
    await page.goto(`/matchup?a=${ben.id}&b=${ada.id}`, { waitUntil: "networkidle" });

    await expect(page.getByText("1–2", { exact: true })).toBeVisible();
    await expect(page.getByText("3 matches played")).toBeVisible();
  });

  test("a single match reads as singular", async ({ page, rivalry }) => {
    await page.goto(`/matchup?a=${rivalry.ada.id}&b=${rivalry.cy.id}`, { waitUntil: "networkidle" });

    await expect(page.getByText("1–0", { exact: true })).toBeVisible();
    await expect(page.getByText("1 match played")).toBeVisible();
    await expect(history(page)).toHaveCount(1);
  });

  test("two players who never met have an empty history", async ({ page, rivalry }) => {
    await page.goto(`/matchup?a=${rivalry.ben.id}&b=${rivalry.cy.id}`, { waitUntil: "networkidle" });

    await expect(page.getByText("0–0", { exact: true })).toBeVisible();
    await expect(page.getByText("No matches recorded yet.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Match history" })).toHaveCount(0);
  });

  test("picking both players on the page shows their head-to-head and writes the URL", async ({ page, rivalry }) => {
    const { ada, ben } = rivalry;
    await page.goto("/matchup", { waitUntil: "networkidle" });
    await expect(page.getByText("Pick two players to see their head-to-head.")).toBeVisible();

    await page.getByRole("combobox", { name: "Player A" }).click();
    await page.keyboard.type(ada.name);
    await page.keyboard.press("Enter");
    await page.waitForURL(`/matchup?a=${ada.id}`);

    // Ada is player A, so player B's picker doesn't offer her.
    await page.getByRole("combobox", { name: "Player B" }).click();
    await page.keyboard.type(ada.name);
    await expect(page.getByRole("option", { name: ada.name })).toHaveCount(0);
    await page.keyboard.press("Control+A");
    await page.keyboard.type(ben.name);
    await page.keyboard.press("Enter");
    await page.waitForURL(`/matchup?a=${ada.id}&b=${ben.id}`);

    await expect(page.getByText("2–1", { exact: true })).toBeVisible();
    await expect(page.getByText("3 matches played")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Player A" })).toHaveValue(ada.name);
    await expect(page.getByRole("combobox", { name: "Player B" })).toHaveValue(ben.name);
  });

  test("asks for two different players when the pair is incomplete or identical", async ({ page, rivalry }) => {
    await page.goto(`/matchup?a=${rivalry.ada.id}`, { waitUntil: "networkidle" });
    await expect(page.getByText("Pick two players to see their head-to-head.")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Player A" })).toHaveValue(rivalry.ada.name);

    await page.goto(`/matchup?a=${rivalry.ada.id}&b=${rivalry.ada.id}`, { waitUntil: "networkidle" });
    await expect(page.getByText("Pick two different players.")).toBeVisible();
  });

  test("says which player id doesn't exist, and keeps the other player picked", async ({ page, rivalry }) => {
    await page.goto(`/matchup?a=${rivalry.ada.id}&b=999999`, { waitUntil: "networkidle" });

    await expect(page.getByText("No player with id 999999. Pick another player.")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Player A" })).toHaveValue(rivalry.ada.name);
    await expect(page.getByRole("combobox", { name: "Player B" })).toHaveValue("");
    await expect(page.getByRole("region", { name: "Head-to-head score" })).toHaveCount(0);
  });
});
