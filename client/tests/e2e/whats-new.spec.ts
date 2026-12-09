import { test, expect } from "./support/fixtures";

// The e2e server shows tests/fixtures/changelog.json (scripts/e2e-server.mjs)
// instead of the git history, so these entries are exact.

test.describe("What's New", () => {
  test("the footer opens What's New, which lists the changes by month, newest first", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("contentinfo").getByRole("link", { name: "What's New" }).click();

    await expect(page).toHaveURL(/\/whats-new$/);
    await expect(page).toHaveTitle("What's New | PongHub");
    await expect(page.getByRole("heading", { level: 1, name: "What's New" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["December 2026", "November 2026"]);

    const december = page.getByRole("region", { name: "December 2026" }).getByRole("listitem");
    await expect(december).toHaveCount(2);
    await expect(december.nth(0)).toContainText("NewTournaments: The top seeds head one group each and everyone else is drawn at random");
    await expect(december.nth(0)).toContainText("8 Dec 2026");
    await expect(december.nth(1)).toContainText("FixTwo matches recorded at the same moment no longer share an id");
    await expect(december.nth(1)).toContainText("4 Dec 2026");

    const november = page.getByRole("region", { name: "November 2026" }).getByRole("listitem");
    await expect(november).toHaveText(["NewHistory: History shows 50 matches at a time, with Show more for older ones20 Nov 2026"]);
  });
});
