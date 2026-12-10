import { test, expect } from "./support/fixtures";
import { authHeaders } from "./support/api";
import { createTournament, deleteTournament, getTournament } from "./support/tournament";
import { card, finishRecording, recordSeries } from "./support/tournament-ui";

// Series lengths per stage, set on a running tournament: the record dialog
// then plays each match at its stage's length, with nothing to pick.

const createdIds: string[] = [];
test.afterEach(async ({ request, token }) => {
  for (const id of createdIds.splice(0)) {
    // Deleting a tournament keeps its games as rated matches. These are removed
    // too, so the history and stats specs don't find extra rows.
    const games = (await getTournament(request, id))?.matches.flatMap((m) => m.matchRecordIds ?? []) ?? [];
    for (const game of games) await request.delete(`/backend/matches/${game}`, { headers: authHeaders(token) });
    await deleteTournament(request, token, id);
  }
});

test("series lengths set on a running tournament decide the length in the record dialog", async ({
  page,
  players,
  request,
  token,
  loggedIn,
}, testInfo) => {
  // Not players 0 and 1: the serial history specs look for those two's exact scores.
  const [one, two] = players.slice(4, 6);
  // Two players: the only match is the final.
  const tournament = await createTournament(request, token, `E2E Formats w${testInfo.parallelIndex} ${Date.now()}`, [one, two]);
  createdIds.push(tournament.id);

  await loggedIn();
  await page.goto(`/tournament/${tournament.id}`);

  await test.step("set them: per stage starts from best of 5 in the knockout and 7 in the final", async () => {
    await page.getByRole("button", { name: "Series length" }).click();
    const dialog = page.getByRole("dialog", { name: "Series length" });
    await expect(dialog.getByRole("radio", { name: "Per match" })).toBeChecked();
    await dialog.getByRole("radio", { name: "Per stage" }).click();
    await expect(dialog.getByRole("radiogroup", { name: "Groups series length" })).toHaveCount(0);
    await expect(dialog.getByRole("radiogroup", { name: "Knockout series length" }).getByRole("radio", { name: "Best of 5" })).toBeChecked();
    await expect(dialog.getByRole("radiogroup", { name: "Final series length" }).getByRole("radio", { name: "Best of 7" })).toBeChecked();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Bo5 knockout · Bo7 final")).toBeVisible();
    expect((await getTournament(request, tournament.id))?.formats).toEqual({ knockout: "bo5", final: "bo7" });
  });

  await test.step("the final is recorded as best of 7, with no length to pick", async () => {
    const final = card(page, one, two);
    await final.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Best of 7")).toBeVisible();
    await expect(dialog.getByRole("radiogroup", { name: "Series length" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await recordSeries(page, final, [one, two], { games: [[11, 5], [11, 6], [11, 7], [11, 8]] });
    await finishRecording(page);
    const saved = await getTournament(request, tournament.id);
    expect(saved).toMatchObject({ status: "completed", winnerId: one.id });
    expect(saved!.matches[0]).toMatchObject({ format: "bo7", scores: [[11, 5], [11, 6], [11, 7], [11, 8]] });
  });
});
