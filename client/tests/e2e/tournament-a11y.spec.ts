import type { APIRequestContext, Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import type { ApiPlayer } from "./support/api";
import { expectNoA11yViolations } from "./support/axe";
import { createTournament, deleteTournament } from "./support/tournament";
import { expectPlayable, openCreateDialog } from "./support/tournament-ui";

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

type GroupsArgs = { page: Page; players: ApiPlayer[]; request: APIRequestContext; token: string; loggedIn: () => Promise<void> };

/** A signed-in groups tournament, once its match rows have become buttons. Returns the first. */
const openGroupsTournament = async ({ page, players, request, token, loggedIn }: GroupsArgs, worker: number) => {
  const tournament = await createTournament(request, token, `E2E A11y w${worker} ${Date.now()}`, players, {
    kind: "groups",
    groupCount: 2,
  });
  createdIds.push(tournament.id);
  await loggedIn();
  await open(page, `/tournament/${tournament.id}`);
  const firstMatch = page.locator('section[data-group="A"] button[data-match-id]').first();
  await expectPlayable(firstMatch);
  return firstMatch;
};

for (const { name, size } of VIEWPORTS) {
  test.describe(`tournament a11y (${name})`, () => {
    test.use({ viewport: size });

    test("create dialog: groups, players picked", async ({ page, players, loggedIn }) => {
      await loggedIn();
      await open(page, "/tournament");
      const dialog = await openCreateDialog(page);
      await dialog.getByRole("radio", { name: "Groups + knockout" }).click();
      for (const player of players) {
        await dialog.getByRole("checkbox", { name: new RegExp(`^${player.name} \\d+ ELO$`) }).click();
      }
      await dialog.getByRole("radio", { name: "Per stage" }).click();
      await dialog.getByText("6 selected").waitFor();
      await expectNoA11yViolations(page, "[role=dialog]");
    });

    // Two tests, not one: on a busy machine the page scan and the dialog scan
    // together ran past the 30s test timeout (#235).
    test("groups tournament, signed in", async ({ page, players, request, token, loggedIn }, testInfo) => {
      await openGroupsTournament({ page, players, request, token, loggedIn }, testInfo.parallelIndex);
      await expectNoA11yViolations(page);
    });

    test("groups tournament: record dialog", async ({ page, players, request, token, loggedIn }, testInfo) => {
      const firstMatch = await openGroupsTournament({ page, players, request, token, loggedIn }, testInfo.parallelIndex);
      await firstMatch.click();
      await expect(page.getByRole("dialog", { name: "Record match" })).toBeVisible();
      await expectNoA11yViolations(page, "[role=dialog]");
    });

    test("groups tournament: series length dialog", async ({ page, players, request, token, loggedIn }, testInfo) => {
      await openGroupsTournament({ page, players, request, token, loggedIn }, testInfo.parallelIndex);
      await page.getByRole("button", { name: "Series length" }).click();
      const dialog = page.getByRole("dialog", { name: "Series length" });
      await dialog.getByRole("radio", { name: "Per stage" }).click();
      await expect(dialog.getByRole("radiogroup", { name: "Groups series length" })).toBeVisible();
      await expectNoA11yViolations(page, "[role=dialog]");
    });
  });
}
