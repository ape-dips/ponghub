import { expect, openStable, test } from "./fixtures";

// Every page route (the pa11y list in .pa11yci.cjs plus the match and
// tournament pages). Redirect-only routes (/standings, /players/stats) are left out.
const routes = [
  { name: "standings", path: "/" },
  { name: "players", path: "/players" },
  { name: "insights", path: "/players/insights?player=3" },
  { name: "compare", path: "/players/compare" },
  { name: "matchup", path: "/matchup?a=2&b=3" },
  { name: "match", path: "/match" },
  { name: "match-report", path: "/match/report" },
  { name: "history", path: "/history" },
  { name: "stats", path: "/stats" },
  { name: "tournaments", path: "/tournament" },
];

test.skip(
  process.platform !== "linux" && !process.env.VISUAL_ANY_OS,
  "Baselines are Linux-only (font rendering differs per OS). Run in CI, or set VISUAL_ANY_OS=1 to try anyway.",
);

for (const { name, path } of routes) {
  test(name, async ({ page }) => {
    await openStable(page, path);
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
  });
}

test("tournament", async ({ page, request }) => {
  // The id is a random UUID made in global-setup.ts; it isn't shown on the page.
  const [tournament] = (await (await request.get("/backend/tournaments")).json()) as { id: string }[];
  await openStable(page, `/tournament/${tournament.id}`);
  await expect(page).toHaveScreenshot("tournament.png", { fullPage: true });
});
