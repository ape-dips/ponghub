import { test, expect } from "./support/fixtures";

// /privacy is public with the accounts toggle off too: Google asks for its URL
// before accounts roll out (#422). The wording is the owner's to review.

test.describe("Privacy", () => {
  test("the footer opens Privacy, which says what is stored, where, and how to delete an account", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();

    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page).toHaveTitle("Privacy | PongHub");
    await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "What PongHub stores",
      "Who sees what",
      "What each sign-in provider shares",
      "Where it is stored",
      "Delete your account",
      "Contact",
    ]);
    // Nobody sees another person's email (#470).
    await expect(page.getByRole("region", { name: "Who sees what" })).toContainText("Only you see your email address.");
    await expect(page.getByRole("main")).toContainText("Neon");
    await expect(page.getByRole("main")).toContainText("Upstash");
    await expect(page.getByRole("main")).toContainText("Resend");
    await expect(page.getByRole("main")).toContainText("Vercel");
  });
});
