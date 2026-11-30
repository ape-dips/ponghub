import { test, expect } from "./support/fixtures";

test.describe("navigation", () => {
  test("leaderboard loads", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "Record a match" })).toBeVisible();
  });

  test("root path is leaderboard and /match/report goes to the match page", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("button", { name: "Record a match" })).toBeVisible();

    await page.goto("/match/report", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/match$/);
    await expect(page.locator('[data-name="match-form"]')).toBeVisible();
  });

  test("legacy /standings redirects to the leaderboard", async ({ page }) => {
    await page.goto("/standings", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("button", { name: "Record a match" })).toBeVisible();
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

  test("leaderboard Win rate column is visible on iPhone 15 viewport (393px)", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const winRateHeader = page.getByRole("columnheader", { name: /win rate/i });
    await expect(winRateHeader).toBeVisible();
    await expect(winRateHeader).toBeInViewport();
  });
});
