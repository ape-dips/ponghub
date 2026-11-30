import { expect, type Locator, type Page } from "@playwright/test";
import type { ApiPlayer } from "./api";
import { ratingsOf } from "./tournament";

// Browser helpers for the tournament pages.

/** The bracket card between two players (or one player and "TBD" if you pass null). */
export const card = (page: Page, one: ApiPlayer, two: ApiPlayer | null): Locator =>
  page
    .getByRole("button")
    .filter({ hasText: one.name })
    .filter({ hasText: two ? two.name : "TBD" });

/** Game scores shown on a card: player one's games first, then player two's. */
export const cardScores = (match: Locator) => match.locator(".tabular-nums span").allTextContents();

type Game = [number, number];

/**
 * Opens a card, enters the games in the record dialog and saves. With `checkRatings`, compares
 * the rating changes the dialog shows against the ratings the API reports
 * before and after. Leaves the dialog open on its "Done" step and returns it.
 */
export const recordSeries = async (
  page: Page,
  match: Locator,
  players: [ApiPlayer, ApiPlayer],
  { format, games, checkRatings = false }: { format?: "Best of 3" | "Best of 5"; games?: Game[]; checkRatings?: boolean } = {},
) => {
  const request = page.request;
  await match.click();
  const dialog = page.getByRole("dialog");
  if (format) await dialog.getByRole("button", { name: format }).click();
  const inputs = dialog.getByRole("textbox");
  for (const [i, [one, two]] of (games ?? []).entries()) {
    await expect(inputs).not.toHaveCount(0);
    await expect.poll(() => inputs.count()).toBeGreaterThanOrEqual((i + 1) * 2);
    await inputs.nth(i * 2).fill(String(one));
    await inputs.nth(i * 2 + 1).fill(String(two));
  }
  // Reading ratings recomputes them server-side, so only do it where asked.
  const before = checkRatings ? await ratingsOf(request, players) : null;
  await dialog.getByRole("button", { name: /^(Save|Update) Result$/ }).click();
  await expect(dialog.getByRole("button", { name: "Done" })).toBeVisible();
  await expect(dialog.getByText(/ELO$/).first()).toBeVisible();
  if (!before) return dialog;
  const after = await ratingsOf(request, players);
  // The API reports whole-number ratings while the dialog rounds the unrounded
  // difference, so the two can differ by 1.
  const shown = (await dialog.getByText(/^[+-]\d+ ELO$/).allTextContents()).map((t) => Number.parseInt(t, 10));
  expect(shown).toHaveLength(2);
  for (const [i, p] of players.entries()) {
    expect(Math.abs(shown[i] - ((after.get(p.id) as number) - (before.get(p.id) as number)))).toBeLessThanOrEqual(1);
  }
  return dialog;
};

export const finishRecording = async (page: Page) => {
  const done = page.getByRole("button", { name: "Done" });
  await done.click();
  // After the final, the winner card replaces the record dialog, so wait for Done only.
  await expect(done).toHaveCount(0);
};
