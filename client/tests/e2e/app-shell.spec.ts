import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";

// The app shell: a top bar and a bottom tab bar below `lg`, the top nav from
// `lg` (docs/design-principles.md, "Mobile first", #224).

const PHONE = { width: 390, height: 844 };
const TABLET = { width: 768, height: 1024 };
const LAPTOP = { width: 1280, height: 800 };

const tabBar = (page: Page) => page.getByRole("navigation", { name: "Main" });
const banner = (page: Page) => page.getByRole("banner");
const moreSheet = (page: Page) => page.getByRole("dialog", { name: "More" });
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

const TABS = [
  { tab: "Leaderboard", from: "/history", path: /\/$/, title: "Leaderboard" },
  { tab: "History", from: "/", path: /\/history$/, title: "Match History" },
  { tab: "Record match", from: "/", path: /\/match$/, title: "Record Match" },
  { tab: "Tournaments", from: "/", path: /\/tournament$/, title: "Tournaments" },
];

const MORE = [
  { link: "Players", path: /\/players$/, title: "Players" },
  { link: "Insights", path: /\/players\/insights/, title: undefined },
  { link: "Compare", path: /\/players\/compare$/, title: undefined },
  { link: "Hall of Fame", path: /\/stats$/, title: undefined },
  { link: "Record by Voice", path: /\/match\/voice$/, title: "Record by Voice" },
];

test.describe("app shell on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  for (const { tab, from, path, title } of TABS) {
    test(`the ${tab} tab opens its page and shows as current`, async ({ page }) => {
      await page.goto(from);
      const link = tabBar(page).getByRole("link", { name: tab });
      await link.tap();
      await expect(page).toHaveURL(path);
      await expect(heading(page, title)).toBeVisible();
      await expect(tabBar(page).getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
      await expect(tabBar(page).locator("[aria-current=page]")).toHaveCount(1);
    });
  }

  test("More opens a sheet by touch, and its links navigate and close it", async ({ page }) => {
    await page.goto("/");
    await tabBar(page).getByRole("button", { name: "More" }).tap();
    await expect(moreSheet(page)).toBeVisible();
    for (const { link } of MORE) await expect(moreSheet(page).getByRole("link", { name: link })).toBeVisible();

    await moreSheet(page).getByRole("link", { name: "Players" }).tap();
    await expect(page).toHaveURL(/\/players$/);
    await expect(heading(page, "Players")).toBeVisible();
    await expect(moreSheet(page)).toHaveCount(0);
  });

  test("the More sheet closes by touch with its close button", async ({ page }) => {
    await page.goto("/");
    await tabBar(page).getByRole("button", { name: "More" }).tap();
    await moreSheet(page).getByRole("button", { name: "Close" }).tap();
    await expect(moreSheet(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
  });

  test("More opens and closes by keyboard, and focus returns to it", async ({ page }) => {
    await page.goto("/");
    const more = tabBar(page).getByRole("button", { name: "More" });
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(moreSheet(page)).toBeVisible();
    await expect(moreSheet(page).locator(":focus")).toHaveCount(1);

    await page.keyboard.press("Escape");
    await expect(moreSheet(page)).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test("a More link is reachable by keyboard", async ({ page }) => {
    await page.goto("/");
    await tabBar(page).getByRole("button", { name: "More" }).focus();
    await page.keyboard.press("Enter");
    const insights = moreSheet(page).getByRole("link", { name: "Insights" });
    for (let i = 0; i < 6 && !(await insights.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    await expect(insights).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/players\/insights/);
  });

  test("pages under More show More as current", async ({ page }) => {
    for (const { path } of [{ path: "/players" }, { path: "/stats" }]) {
      await page.goto(path);
      await expect(tabBar(page).getByRole("button", { name: "More" })).toHaveAttribute("data-active", "true");
      await expect(tabBar(page).locator("[aria-current=page]")).toHaveCount(0);
    }
  });

  test("sign-in is in the top bar", async ({ page }) => {
    await page.goto("/");
    await banner(page).getByRole("button", { name: "Sign in" }).tap();
    await expect(page.getByRole("dialog", { name: "Enter access code" })).toBeVisible();
  });

  test("the tab bar never covers the end of a page", async ({ page }) => {
    await page.goto("/history", { waitUntil: "networkidle" });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const barTop = await tabBar(page).evaluate((el) => el.getBoundingClientRect().top);
    const contentBottom = await page.locator("#content").evaluate((el) => {
      const last = [...el.querySelectorAll("*")].filter((n) => n.getBoundingClientRect().height > 0);
      return Math.max(...last.map((n) => n.getBoundingClientRect().bottom));
    });
    expect(contentBottom).toBeLessThanOrEqual(barTop);
  });
});

test.describe("app shell on a tablet", () => {
  test.use({ viewport: TABLET, hasTouch: true });

  test("uses the tab bar, not the top nav links", async ({ page }) => {
    await page.goto("/");
    await expect(tabBar(page)).toBeVisible();
    await expect(banner(page).getByRole("link", { name: "History" })).toBeHidden();
    await expect(banner(page).getByRole("button", { name: "Sign in" })).toBeVisible();
  });
});

test.describe("app shell on a laptop", () => {
  test.use({ viewport: LAPTOP });

  test("the top nav replaces the tab bar and marks the current page", async ({ page }) => {
    await page.goto("/history");
    const nav = banner(page).getByRole("navigation", { name: "Main" });
    await expect(nav).toBeVisible();
    await expect(page.locator("nav[aria-label=Main]:visible")).toHaveCount(1);
    await expect(nav.getByRole("link", { name: "History" })).toHaveAttribute("aria-current", "page");

    await nav.getByRole("link", { name: "Tournaments" }).click();
    await expect(page).toHaveURL(/\/tournament$/);
    await banner(page).getByRole("link", { name: "Record match" }).click();
    await expect(page).toHaveURL(/\/match$/);
  });

  test("the More menu lists the other pages and opens them", async ({ page }) => {
    await page.goto("/");
    await banner(page).getByRole("button", { name: "More" }).click();
    const menu = page.getByRole("menu");
    for (const { link } of MORE) await expect(menu.getByRole("menuitem", { name: link })).toBeVisible();
    await menu.getByRole("menuitem", { name: "Hall of Fame" }).click();
    await expect(page).toHaveURL(/\/stats$/);
  });

  test("More opens the full-screen voice page, which links back to the match form", async ({ page }) => {
    await page.goto("/");
    await banner(page).getByRole("button", { name: "More" }).click();
    await page.getByRole("menu").getByRole("menuitem", { name: "Record by Voice" }).click();
    await expect(page).toHaveURL(/\/match\/voice$/);
    await expect(heading(page, "Record by Voice")).toBeVisible();
    await expect(banner(page)).toHaveCount(0);

    await page.getByRole("link", { name: "Record Match" }).click();
    await expect(page).toHaveURL(/\/match$/);
    await expect(heading(page, "Record Match")).toBeVisible();
  });

  test("More lists only the app's pages; the footer links to What's New, Privacy and the code on GitHub", async ({ page }) => {
    await page.goto("/");
    await banner(page).getByRole("button", { name: "More" }).click();
    await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText(MORE.map((item) => item.link));
    await page.keyboard.press("Escape");

    const footer = page.getByRole("contentinfo");
    await expect(footer.getByRole("link")).toHaveCount(3);
    await expect(footer.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    await expect(footer.getByRole("link", { name: "PongHub on GitHub" })).toHaveAttribute("href", "https://github.com/ape-dips/ponghub");
    await footer.getByRole("link", { name: "What's New" }).click();
    await expect(page).toHaveURL(/\/whats-new$/);
  });
});
