import { test, expect } from "./support/fixtures";
import { listStoredMatches, newestFirst } from "./support/matches";
import { expectToast, watchToasts } from "./support/toasts";
import { expectRows, filterBy, historyRows, nameIndex, rowAction, rowWinner } from "./support/history-page";
import type { Page } from "@playwright/test";
import type { ApiPlayer } from "./support/api";

// Logged-in edit and delete on /history. Each test works on a match it just
// recorded; that match is the newest between its two players, so it is the
// first row once the list is filtered to the pair.
//
// Serial, not parallel: edits and deletes rewrite the whole match list, so a
// parallel writer can silently undo them (#140). Rename to a plain *.spec.ts
// once #140 is fixed.

const openPair = async (page: Page, a: ApiPlayer, b: ApiPlayer) => {
  await page.goto("/history");
  await filterBy(page, "Player", a);
  await filterBy(page, "Opponent", b);
  return historyRows(page);
};

const storedMatch = async (page: Page, id: number) => (await listStoredMatches(page.request)).find((m) => m.id === id);

test.beforeEach(({ page }) => watchToasts(page));

test.describe("editing and deleting matches", () => {
  test("editing the scores updates the row and the stored match", async ({ page, players, record, loggedIn }) => {
    const [a, b] = players;
    const match = await record(a, b, [11, 7]);
    await loggedIn();
    const rows = await openPair(page, a, b);

    await rowAction(rows.first(), "Edit", a, b);
    await expect(page.getByLabel("Player one points")).toHaveValue("11");
    await expect(page.getByLabel("Player two points")).toHaveValue("7");
    await page.getByLabel("Player two points").fill("9");
    await page.getByRole("button", { name: "Save" }).click();

    await expectToast(page, "Match updated", `${a.name} vs ${b.name} now 11–9`);
    await expect(rows.first()).toContainText(`${a.name} 11-9 ${b.name}`);
    await expect(rowWinner(rows.first())).toHaveText(a.name);
    expect(await storedMatch(page, match.id)).toMatchObject({ scores: [11, 9], winnerId: a.id });
  });

  test("editing can flip the winner", async ({ page, players, record, loggedIn }) => {
    const [a, b] = players;
    const match = await record(a, b, [11, 7]);
    await loggedIn();
    const rows = await openPair(page, a, b);

    await rowAction(rows.first(), "Edit", a, b);
    await page.getByLabel("Player one points").fill("8");
    await page.getByLabel("Player two points").fill("11");
    await page.getByRole("button", { name: `Player two ${b.name}` }).click();
    await page.getByRole("button", { name: "Save" }).click();

    await expect(rows.first()).toContainText(`${a.name} 8-11 ${b.name}`);
    await expect(rowWinner(rows.first())).toHaveText(b.name);
    expect(await storedMatch(page, match.id)).toMatchObject({ scores: [8, 11], winnerId: b.id });
  });

  test("an invalid edit is refused and cancelling leaves the match untouched", async ({
    page,
    players,
    record,
    loggedIn,
  }) => {
    const [a, b] = players;
    const match = await record(a, b, [11, 7]);
    await loggedIn();
    const rows = await openPair(page, a, b);

    await rowAction(rows.first(), "Edit", a, b);
    await page.getByLabel("Player two points").fill("11");
    await page.getByRole("button", { name: "Save" }).click();
    await expectToast(page, "Matches cannot tie");
    await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
    expect(await storedMatch(page, match.id)).toMatchObject({ scores: [11, 7] });

    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
    await expect(rows.first()).toContainText(`${a.name} 11-7 ${b.name}`);
    expect(await storedMatch(page, match.id)).toMatchObject({ scores: [11, 7], winnerId: a.id });
  });

  test("deleting a match asks for confirmation, then removes the row and the stored match", async ({
    page,
    players,
    record,
    loggedIn,
  }) => {
    const [a, b] = players;
    const match = await record(a, b, [14, 12]);
    await loggedIn();
    const rows = await openPair(page, a, b);
    const before = await rows.count();
    await expect(rows.first()).toContainText(`${a.name} 14-12 ${b.name}`);
    
    // Dismissing the confirmation keeps everything.
    const dismissed = page.waitForEvent("dialog").then(async (dialog) => {
      expect(dialog.message()).toBe(`Delete the match between ${a.name} and ${b.name}? This action cannot be undone.`);
      await dialog.dismiss();
    });
    await rowAction(rows.first(), "Delete", a, b);
    await dismissed;
    await expect(rows).toHaveCount(before);
    expect(await storedMatch(page, match.id)).toBeDefined();

    page.once("dialog", (dialog) => void dialog.accept());
    await rowAction(rows.first(), "Delete", a, b);

    await expectToast(page, "Match removed");
    expect(await storedMatch(page, match.id)).toBeUndefined();
    // Not `before - 1`: past 50 matches the pair's 51st moves up into the page.
    await expectRows(page, newestFirst(await listStoredMatches(page.request), a.id, b.id), nameIndex(a, b));
  });
});

test.describe("editing and deleting matches on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Edit and Delete in the row menu change and remove the stored match", async ({
    page,
    players,
    record,
    loggedIn,
  }) => {
    const [a, b] = players;
    const match = await record(a, b, [11, 5]);
    await loggedIn();
    const rows = await openPair(page, a, b);

    await rowAction(rows.first(), "Edit", a, b);
    await page.getByLabel("Player two points").fill("8");
    await page.getByRole("button", { name: "Save" }).click();
    await expectToast(page, "Match updated", `${a.name} vs ${b.name} now 11–8`);
    await expect(rows.first()).toContainText(`${a.name} 11-8 ${b.name}`);
    expect(await storedMatch(page, match.id)).toMatchObject({ scores: [11, 8], winnerId: a.id });

    // These players keep their matches across tests, and other specs record 11-8
    // games between them too (a tournament series in tournament-formats.spec.ts),
    // so check that this match's row went, not that no 11-8 row is left.
    const sameScore = rows.filter({ hasText: `${a.name} 11-8 ${b.name}` });
    const before = await sameScore.count();
    page.once("dialog", (dialog) => void dialog.accept());
    await rowAction(rows.first(), "Delete", a, b);
    await expectToast(page, "Match removed");
    await expect(sameScore).toHaveCount(before - 1);
    expect(await storedMatch(page, match.id)).toBeUndefined();
  });
});
