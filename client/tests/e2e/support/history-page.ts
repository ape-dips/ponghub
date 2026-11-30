import { expect, type Locator, type Page } from "@playwright/test";
import type { Match } from "@/lib/types";
import type { ApiPlayer } from "./api";
import { rowText } from "./matches";

// Page helpers for /history, shared by the history and auth specs.

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const historyRows = (page: Page): Locator => page.locator("article ul > li");

/** Picks a player in one of the filter comboboxes by typing the full name. */
export const filterBy = async (page: Page, label: "Filter player" | "And opponent", player: ApiPlayer) => {
  const input = page.getByRole("combobox", { name: label });
  await input.click();
  await page.keyboard.type(player.name);
  await page.getByRole("option", { name: player.name, exact: true }).click();
  await expect(input).toHaveValue(player.name);
};

export const nameIndex = (...players: ApiPlayer[]) => new Map(players.map((p) => [p.id, p.name]));

/** The visible rows must be exactly these matches, in this order. */
export const expectRows = async (page: Page, matches: Match[], names: Map<number, string>) => {
  if (matches.length === 0) {
    await expect(page.getByText("No matches found for the selected players.")).toBeVisible();
    await expect(historyRows(page)).toHaveCount(0);
    return;
  }
  const rows = historyRows(page);
  await expect(rows).toHaveCount(matches.length);
  // One assertion for the whole list: players keep their matches across runs,
  // so the list can be long and a per-row loop gets slow.
  await expect(rows).toHaveText(
    matches.map(
      (match) => new RegExp(`^${escapeRegExp(rowText(match, names))}Winner: ${escapeRegExp(names.get(match.winnerId)!)}`),
    ),
  );
};
