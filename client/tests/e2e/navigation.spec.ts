import { test, expect } from "./support/fixtures";

test.describe("navigation", () => {
  test("leaderboard loads", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeVisible();
  });

  test("root path is leaderboard and /match/report goes to the match page", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeVisible();

    await page.goto("/match/report", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/match$/);
    await expect(page.locator('[data-name="match-form"]')).toBeVisible();
  });

  test("league pages (/league/<id>/...) don't exist while the accounts toggle is off", async ({ page }) => {
    for (const path of ["/league/legacy", "/league/legacy/players", "/league/legacy/tournament", "/group/office/players"]) {
      const response = await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(response?.status(), path).toBe(404);
    }
  });

  test("account pages (/settings, /reset-password) don't exist while the accounts toggle is off", async ({ page }) => {
    for (const path of ["/settings", "/reset-password", "/reset-password?token=abc"]) {
      const response = await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(response?.status(), path).toBe(404);
    }
  });

  test("an unknown URL answers 404 with PongHub's own page and a way back to the Leaderboard", async ({ page }) => {
    const response = await page.goto("/no-such-page", { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle("Page Not Found | PongHub");
    await expect(page.getByRole("heading", { level: 1, name: "Could not find this page" })).toBeVisible();
    await page.getByRole("main").getByRole("link", { name: "Go to the Leaderboard" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeVisible();
  });

  test("a tournament that doesn't exist answers 404 with the 404 page's title, not the tournament page's", async ({ page }) => {
    for (const path of ["/tournament/zzz", "/tournament/zzz/display"]) {
      const response = await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(response?.status(), path).toBe(404);
      await expect(page, path).toHaveTitle("Page Not Found | PongHub");
      await expect(page.getByRole("heading", { level: 1, name: "Could not find this page" }), path).toBeVisible();
    }
  });

  test("legacy /standings redirects to the leaderboard", async ({ page }) => {
    await page.goto("/standings", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeVisible();
  });

  test("navigation menu routes to match, history, and players", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const banner = page.getByRole("banner");
    await expect(banner.getByRole("link", { name: "Record match" })).toBeVisible();
    await expect(banner.getByRole("link", { name: "History" })).toBeVisible();
    await expect(banner.getByRole("button", { name: "More" })).toBeVisible();

    await page.goto("/match", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/match$/);
    await expect(page.locator('[data-name="match-form"]')).toBeVisible();

    await page.goto("/history", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/history$/);
    await expect(page.getByRole("button", { name: "Clear filters" })).toBeVisible();

    await page.goto("/players", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/players$/);
    await expect(page.getByRole("button", { name: "Add player" })).toBeVisible();
  });

  test("on an iPhone 15 (393px) the leaderboard keeps rank, player and ELO and drops the win rate column", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const table = page.locator("#leaderboard-rankings");
    for (const name of ["Rank", "Player", "ELO"]) {
      await expect(table.getByRole("columnheader", { name, exact: true })).toBeInViewport();
    }
    await expect(table.getByRole("columnheader", { name: "Win rate" })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
  });

  test("on desktop the leaderboard adds the win rate, 7-day change and form columns", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const table = page.locator("#leaderboard-rankings");
    for (const name of ["Rank", "Player", "Form", "Win rate", "7 days", "ELO"]) {
      await expect(table.getByRole("columnheader", { name, exact: true })).toBeVisible();
    }
  });
});
