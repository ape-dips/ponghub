import { expect, type Locator, type Page } from "@playwright/test";
import { MATCH_HISTORY_PAGE_SIZE } from "@/lib/config";
import type { Match } from "@/lib/types";
import type { ApiPlayer } from "./api";
import { rowText } from "./matches";

// Page helpers for /history, shared by the history and auth specs.

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "14:05": a row shows only the time, its day is the heading above it (#434). */
const TIME = String.raw`\d{2}:\d{2}`;

// CSS, not a role query: tests check the rows behind an open sign-in dialog, where the list is aria-hidden.
// One list per day, each labelled "Matches, <day heading>" (#434).
export const historyRows = (page: Page): Locator => page.locator('ul[aria-label^="Matches"] > li');

/** Picks a player in one of the filter comboboxes by typing the full name. */
export const filterBy = async (page: Page, label: "Player" | "Opponent", player: ApiPlayer) => {
  const input = page.getByRole("combobox", { name: label, exact: true });
  await input.click();
  await page.keyboard.type(player.name);
  await page.getByRole("option", { name: player.name, exact: true }).click();
  await expect(input).toHaveValue(player.name);
};

/** Opens the row's overflow menu and picks Edit, Delete or Rematch. */
export const rowAction = async (row: Locator, action: "Edit" | "Delete" | "Rematch", a: ApiPlayer, b: ApiPlayer) => {
  const page = row.page();
  await row.getByRole("button", { name: `Actions for ${a.name} vs ${b.name}` }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
};

/** The emphasised (winning) name in a row. */
export const rowWinner = (row: Locator): Locator => row.locator("strong");

export const nameIndex = (...players: ApiPlayer[]) => new Map(players.map((p) => [p.id, p.name]));

/**
 * The visible rows must be exactly these matches, in this order. Players keep
 * their matches across runs, so past one page only the first page shows, under
 * "Showing 50 of N matches".
 */
export const expectRows = async (page: Page, allMatches: Match[], names: Map<number, string>) => {
  if (allMatches.length === 0) {
    await expect(page.getByText("No matches for these filters.")).toBeVisible();
    await expect(historyRows(page)).toHaveCount(0);
    return;
  }
  const matches = allMatches.slice(0, MATCH_HISTORY_PAGE_SIZE);
  const showMore = page.getByRole("button", { name: "Show more" });
  if (allMatches.length > matches.length) {
    await expect(page.getByText(`Showing ${matches.length} of ${allMatches.length} matches`)).toBeVisible();
  } else {
    await expect(showMore).toHaveCount(0);
  }
  const rows = historyRows(page);
  await expect(rows).toHaveCount(matches.length);
  // One assertion for the whole list: players keep their matches across runs,
  // so the list can be long and a per-row loop gets slow.
  await expect(rows).toHaveText(matches.map((match) => new RegExp(`^${escapeRegExp(rowText(match, names))} ${TIME}$`)));
  await expect(rows.locator("strong")).toHaveText(matches.map((match) => names.get(match.winnerId)!));
};
