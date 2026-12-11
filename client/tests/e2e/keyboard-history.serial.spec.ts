import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import type { ApiPlayer } from "./support/api";
import { historyRows } from "./support/history-page";
import { waitForHydration } from "./support/hydration";
import { expectFocusRing, tabExpect, tabTo } from "./support/keyboard";
import { listStoredMatches } from "./support/matches";
import { expectToast, watchToasts } from "./support/toasts";

// Editing and deleting matches in History with the keyboard only (#297): no
// click() anywhere in this file. Serial for the same reason as
// history-manage.serial.spec.ts: edits and deletes rewrite the whole match list (#140).

const VIEWPORTS = [
  { name: "desktop", viewport: { width: 1280, height: 900 } },
  { name: "phone", viewport: { width: 390, height: 844 } },
] as const;

const storedMatch = async (page: Page, id: number) => (await listStoredMatches(page.request)).find((m) => m.id === id);

/** Opens /history and filters it to the pair by typing in both filters. */
const openPair = async (page: Page, a: ApiPlayer, b: ApiPlayer) => {
  await page.goto("/history");
  await waitForHydration(page);
  for (const [label, player] of [["Player", a], ["Opponent", b]] as const) {
    const filter = page.getByRole("combobox", { name: label, exact: true });
    await tabTo(page, filter);
    await page.keyboard.type(player.name);
    await page.keyboard.press("Enter");
    await expect(filter).toHaveValue(player.name);
  }
  return historyRows(page);
};

const actions = (page: Page, a: ApiPlayer, b: ApiPlayer) =>
  page.getByRole("button", { name: `Actions for ${a.name} vs ${b.name}` });

/**
 * From the focused actions button: Enter opens the menu on Edit; Delete is one ↑ away
 * (the menu wraps). Waits for each item like a player watching the menu would.
 */
const pickFromMenu = async (page: Page, item: "Edit" | "Delete") => {
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Edit" })).toBeFocused();
  if (item === "Delete") {
    await page.keyboard.press("ArrowUp");
    await expect(page.getByRole("menuitem", { name: "Delete" })).toBeFocused();
  }
  await page.keyboard.press("Enter");
};

for (const { name, viewport } of VIEWPORTS) {
  test.describe(`history with the keyboard only, ${name}`, () => {
    test.use({ viewport });
    test.beforeEach(({ page }) => watchToasts(page));

    test("edit a match: the menu opens the form, Enter saves, focus returns to the row", async ({
      page,
      players,
      record,
      loggedIn,
    }) => {
      const [a, b] = players;
      const match = await record(a, b, [11, 7]);
      await loggedIn();
      const rows = await openPair(page, a, b);
      const trigger = actions(page, a, b).first();

      await tabTo(page, trigger);
      await expectFocusRing(page);
      await pickFromMenu(page, "Edit");

      // Focus lands in the form, on its first field, and Tab walks it in reading order.
      const editForm = page.getByRole("form", { name: "Edit match" });
      await expect(editForm.getByRole("combobox", { name: "Player one" })).toBeFocused();
      await tabExpect(page, editForm.getByLabel("Player one points"));
      await tabExpect(page, editForm.getByRole("combobox", { name: "Player two" }));
      await tabExpect(page, editForm.getByLabel("Player two points"));
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("9");
      await page.keyboard.press("Enter");

      await expectToast(page, "Match updated", `${a.name} vs ${b.name} now 11–9`);
      await expect(editForm).toBeHidden();
      await expect(rows.first()).toContainText(`${a.name} 11-9 ${b.name}`);
      await expect(trigger).toBeFocused();
      expect(await storedMatch(page, match.id)).toMatchObject({ scores: [11, 9], winnerId: a.id });
    });

    test("Escape and Cancel leave the edit with the match untouched and focus on the row", async ({
      page,
      players,
      record,
      loggedIn,
    }) => {
      const [a, b] = players;
      const match = await record(a, b, [11, 5]);
      await loggedIn();
      await openPair(page, a, b);
      const trigger = actions(page, a, b).first();
      const editForm = page.getByRole("form", { name: "Edit match" });

      await tabTo(page, trigger);
      await pickFromMenu(page, "Edit");
      await expect(editForm.getByRole("combobox", { name: "Player one" })).toBeFocused();
      await tabExpect(page, editForm.getByLabel("Player one points"));
      await page.keyboard.type("3");
      await page.keyboard.press("Escape");
      await expect(editForm).toBeHidden();
      await expect(trigger).toBeFocused();

      await pickFromMenu(page, "Edit");
      await expect(editForm.getByRole("combobox", { name: "Player one" })).toBeFocused();
      await tabTo(page, editForm.getByRole("button", { name: "Cancel" }));
      await page.keyboard.press("Enter");
      await expect(editForm).toBeHidden();
      await expect(trigger).toBeFocused();
      expect(await storedMatch(page, match.id)).toMatchObject({ scores: [11, 5] });
    });

    test("delete a match: ↑ wraps to Delete, and focus moves to the next row", async ({
      page,
      players,
      record,
      loggedIn,
    }) => {
      const [a, b] = players;
      const older = await record(a, b, [11, 2]);
      const newer = await record(a, b, [11, 3]);
      await loggedIn();
      const rows = await openPair(page, a, b);
      await expect(rows.first()).toContainText(`${a.name} 11-3 ${b.name}`);

      // Cancelling the browser's confirmation keeps the match and focus on its row.
      page.once("dialog", (dialog) => dialog.dismiss());
      await tabTo(page, actions(page, a, b).first());
      await pickFromMenu(page, "Delete");
      await expect(actions(page, a, b).first()).toBeFocused();
      expect(await storedMatch(page, newer.id)).toBeDefined();

      page.once("dialog", (dialog) => dialog.accept());
      await pickFromMenu(page, "Delete");
      await expectToast(page, "Match removed");
      await expect(rows.first()).toContainText(`${a.name} 11-2 ${b.name}`);
      // The row that took its place has focus.
      await expect(actions(page, a, b).first()).toBeFocused();
      expect(await storedMatch(page, newer.id)).toBeUndefined();
      expect(await storedMatch(page, older.id)).toBeDefined();
    });
  });
}
