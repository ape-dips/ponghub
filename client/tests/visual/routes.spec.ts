import { routes, tournamentPath } from "../design/routes.mjs";
import { expect, openStable, test } from "./fixtures";

// Every page route (tests/design/routes.ts), plus the tournament detail page below.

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
  const path = await tournamentPath(request);
  if (!path) throw new Error("visual: global-setup.ts should have created a tournament");
  await openStable(page, path);
  await expect(page).toHaveScreenshot("tournament.png", { fullPage: true });
});

test("tournament-display", async ({ page, request }) => {
  const path = await tournamentPath(request);
  if (!path) throw new Error("visual: global-setup.ts should have created a tournament");
  await openStable(page, `${path}/display`);
  await expect(page).toHaveScreenshot("tournament-display.png");
});
