import type { Page } from "@playwright/test";
import { test } from "./support/fixtures";
import { expectNoA11yViolations } from "./support/axe";
import { createTournament, deleteTournament } from "./support/tournament";

// axe on the tournament widgets (#222): the create dialog with group options,
// a groups tournament signed in, and the record dialog, on desktop and phone.
// The page routes themselves are in a11y.spec.ts.

const VIEWPORTS = [
  { name: "desktop", size: { width: 1280, height: 800 } },
  { name: "mobile", size: { width: 375, height: 700 } },
];

const createdIds: string[] = [];
test.afterEach(async ({ request, token }) => {
  for (const id of createdIds.splice(0)) await deleteTournament(request, token, id);
});

// Each test waits for the element it checks, so the page only needs to have loaded.
const open = (page: Page, path: string) => page.goto(path, { waitUntil: "domcontentloaded" });

for (const { name, size } of VIEWPORTS) {
  test.describe(`tournament a11y (${name})`, () => {
    test.use({ viewport: size });

    test("create dialog: groups, players picked", async ({ page, players, loggedIn }) => {
      await loggedIn();
      await open(page, "/tournament");
      await page.getByRole("button", { name: "New tournament" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("radio", { name: "Groups + knockout" }).click();
      for (const player of players) {
        await dialog.getByRole("checkbox", { name: new RegExp(`^${player.name} \\d+ ELO$`) }).click();
      }
      await dialog.getByText("6 selected").waitFor();
      await expectNoA11yViolations(page, "[role=dialog]");
    });

    test("groups tournament, signed in, and its record dialog", async ({ page, players, request, token, loggedIn }, testInfo) => {
      const tournament = await createTournament(request, token, `E2E A11y w${testInfo.parallelIndex} ${Date.now()}`, players, {
        kind: "groups",
        groupCount: 2,
      });
      createdIds.push(tournament.id);
      await loggedIn();
      await open(page, `/tournament/${tournament.id}`);
      await page.locator('section[data-group="A"]').waitFor();
      await expectNoA11yViolations(page);

      await page.locator('section[data-group="A"] button[data-match-id]').first().click();
      await page.getByRole("dialog", { name: "Record match" }).waitFor();
      await expectNoA11yViolations(page, "[role=dialog]");
    });
  });
}
