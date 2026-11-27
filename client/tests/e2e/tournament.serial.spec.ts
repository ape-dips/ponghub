import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixtures";
import type { ApiPlayer } from "./support/api";
import {
  createTournament,
  deleteTournament,
  expectedSeeding,
  getTournament,
  ratingsOf,
  storedMatches,
} from "./support/tournament";
import { card, cardScores, finishRecording, recordSeries } from "./support/tournament-ui";

// WORKAROUND #193: tournament storage is read-modify-write, so two workers
// creating, deleting or finishing tournaments at the same moment can drop one
// (the page 404s). Until #193 is fixed this spec is serial: it runs alone, after
// the parallel specs. Move it back to tournament.spec.ts when #193 is green.
// Tournaments are otherwise not global state: each test names its own and
// deletes it afterwards, so repeated local runs do not pile them up.
//
// The series winner is derived from the games typed into the dialog, so the UI
// can't hit #137 (the API accepting a winner that contradicts the scores). That
// stays covered by the integration test.

const createdIds: string[] = [];
test.afterEach(async ({ request, token }) => {
  for (const id of createdIds.splice(0)) await deleteTournament(request, token, id);
});

/**
 * Gives the players distinct ratings from any starting point: each beats the
 * next two, 11-0. A single chain of wins leaves middle players tied on a fresh
 * database, which would make the seeding ambiguous.
 */
const spreadRatings = async (
  record: (winner: ApiPlayer, loser: ApiPlayer, scores?: [number, number]) => Promise<unknown>,
  players: ApiPlayer[],
) => {
  for (const [i, winner] of players.entries()) {
    for (const loser of players.slice(i + 1, i + 3)) await record(winner, loser, [11, 0]);
  }
};

const tournamentIdFromUrl = (page: Page) => /\/tournament\/([\w-]+)$/.exec(page.url())![1];

test.describe("tournament bracket", () => {
  test("six players: seeding, byes, series, rounds and champion", async ({
    page,
    players,
    record,
    request,
    loggedIn,
  }, testInfo) => {
    await spreadRatings(record, players);
    const [s1, s2, s3, s4, s5, s6] = await expectedSeeding(request, players);
    const name = `E2E Cup w${testInfo.parallelIndex} ${Date.now()}`;

    await loggedIn();
    await page.goto("/tournament", { waitUntil: "domcontentloaded" });

    await test.step("create it from the dialog, with the seed preview in rating order", async () => {
      await page.getByRole("button", { name: "+ New Tournament" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Tournament Name").fill(name);
      // Pick in reverse of seed order: seeding must come from ratings, not clicks.
      for (const player of [s6, s5, s4, s3, s2, s1]) {
        await dialog.getByRole("button", { name: `${player.name} ELO` }).click();
      }
      await expect(dialog.getByText("6 selected")).toBeVisible();
      const seeds = dialog.getByText(/^Seed \d+$/);
      await expect(seeds).toHaveCount(6);
      for (const [i, player] of [s1, s2, s3, s4, s5, s6].entries()) {
        await expect(seeds.nth(i)).toHaveText(`Seed ${i + 1}`);
        await expect(seeds.nth(i).locator("xpath=following-sibling::p[1]")).toHaveText(player.name);
      }
      await dialog.getByRole("button", { name: "Create Tournament" }).click();
      await expect(page).toHaveURL(/\/tournament\/[\w-]+$/);
    });
    const id = tournamentIdFromUrl(page);
    createdIds.push(id);

    await test.step("bracket: three rounds, two byes, top seeds waiting in round two", async () => {
      await expect(page.getByRole("heading", { name })).toBeVisible();
      await expect(page.getByText(/^6 players · /)).toBeVisible();
      await expect(page.getByText("Active", { exact: true })).toBeVisible();
      for (const label of ["Quarterfinal", "Semifinal", "Final"]) {
        await expect(page.getByText(label, { exact: true })).toBeVisible();
      }
      // Seeds 1 and 2 skip round one; 4v5 and 3v6 are played.
      const byes = page.locator("div.border-dashed");
      await expect(byes).toHaveCount(2);
      await expect(byes.nth(0)).toContainText(s1.name);
      await expect(byes.nth(1)).toContainText(s2.name);
      await expect(byes.first()).toContainText("BYE — auto advanced");
      await expect(card(page, s4, s5)).toBeEnabled();
      await expect(card(page, s3, s6)).toBeEnabled();
      await expect(card(page, s1, null)).toBeDisabled();
      await expect(card(page, s2, null)).toBeDisabled();
      const tournament = await getTournament(request, id);
      expect(tournament?.participantIds).toEqual([s1, s2, s3, s4, s5, s6].map((p) => p.id));
    });

    await test.step("round one, best of 1: the higher seed wins 11-9", async () => {
      await recordSeries(page, card(page, s4, s5), [s4, s5], { checkRatings: true });
      await finishRecording(page);
      await expect(card(page, s4, s5)).toContainText("Click to edit");
      expect(await cardScores(card(page, s4, s5))).toEqual(["11", "9"]);
      await expect(card(page, s1, s4)).toBeEnabled();
    });

    await test.step("round one, best of 3: the 6 seed upsets the 3 seed 2-1", async () => {
      const dialog = await recordSeries(page, card(page, s3, s6), [s3, s6], {
        format: "Best of 3",
        games: [[11, 9], [7, 11], [8, 11]],
      });
      await expect(dialog.getByText("Series: 1 – 2")).toBeVisible();
      await finishRecording(page);
      expect(await cardScores(card(page, s3, s6))).toEqual(["11", "7", "8", "9", "11", "11"]);
      await expect(card(page, s2, s6)).toBeEnabled();
    });

    await test.step("semifinals: the 1 seed wins, the 6 seed upsets the 2 seed", async () => {
      await recordSeries(page, card(page, s1, s4), [s1, s4]);
      await finishRecording(page);
      await recordSeries(page, card(page, s2, s6), [s2, s6], { games: [[5, 11]] });
      await finishRecording(page);
      expect(await cardScores(card(page, s2, s6))).toEqual(["5", "11"]);
      await expect(card(page, s1, s6)).toBeEnabled();
      await expect(page.getByText("Tournament Winner")).toHaveCount(0);
    });

    await test.step("final, best of 3: the champion is shown", async () => {
      await recordSeries(page, card(page, s1, s6), [s1, s6], { format: "Best of 3", games: [[11, 6], [11, 8]], checkRatings: true });
      await finishRecording(page);
      const winnerCard = page.getByRole("dialog");
      await expect(winnerCard.getByRole("heading", { name: "Tournament Winner" })).toBeAttached();
      await expect(winnerCard.getByText(s1.name, { exact: true })).toBeVisible();
      await expect(winnerCard.getByText(name, { exact: true })).toBeVisible();
      await winnerCard.getByRole("button", { name: "Close", exact: true }).click();
      await expect(page.getByText("Tournament Winner")).toBeVisible();
      expect(await cardScores(card(page, s1, s6))).toEqual(["11", "11", "6", "8"]);
    });

    await test.step("results show up in the games recorded, ratings and history", async () => {
      const tournament = (await getTournament(request, id))!;
      expect(tournament).toMatchObject({ status: "completed", winnerId: s1.id });
      const recorded = tournament.matches.flatMap((m) => m.matchRecordIds ?? []);
      expect(recorded).toHaveLength(1 + 3 + 1 + 1 + 2);
      // Stored scores follow the match's own player order, so read them per player.
      const stored = await storedMatches(request);
      const upsetIds = tournament.matches.find((m) => m.id === "r0m3")?.matchRecordIds ?? [];
      const upsetGames = stored.filter((m) => upsetIds.includes(m.id)).sort((x, y) => x.id - y.id);
      expect(upsetGames.map((m) => [m.scores[m.playerIds.indexOf(s3.id)], m.scores[m.playerIds.indexOf(s6.id)]])).toEqual([
        [11, 9],
        [7, 11],
        [8, 11],
      ]);
      const ratings = await ratingsOf(request, players);
      expect(Math.max(...(ratings.values() as Iterable<number>))).toBe(ratings.get(s1.id));
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.getByText("Completed", { exact: true })).toBeVisible();
      await page.goto("/history", { waitUntil: "domcontentloaded" });
      await expect(page.getByText(`${s3.name} 11-9 ${s6.name}`).first()).toBeVisible();
      await expect(page.getByText(`${s1.name} 11-8 ${s6.name}`).first()).toBeVisible();
    });

    await test.step("the list shows it as completed with its winner", async () => {
      await page.goto("/tournament", { waitUntil: "domcontentloaded" });
      const row = page.getByRole("link").filter({ hasText: name });
      await expect(row).toContainText("Completed");
      await expect(row).toContainText("6 players");
      await expect(row).toContainText(`Winner: ${s1.name}`);
    });

    await test.step("deleting it removes it from the list", async () => {
      await page.getByRole("link").filter({ hasText: name }).click();
      await page.getByRole("button", { name: "Delete tournament" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
      await expect(page).toHaveURL(/\/tournament$/);
      await expect(page.getByRole("link").filter({ hasText: name })).toHaveCount(0);
    });
  });

  test("editing a played result clears the rounds that depended on it", async ({
    page,
    players,
    record,
    request,
    token,
    loggedIn,
  }, testInfo) => {
    const four = players.slice(0, 4);
    await spreadRatings(record, players);
    const [s1, s2, s3, s4] = await expectedSeeding(request, four);
    const tournament = await createTournament(request, token, `E2E Edit w${testInfo.parallelIndex} ${Date.now()}`, four);
    createdIds.push(tournament.id);

    await loggedIn();
    await page.goto(`/tournament/${tournament.id}`, { waitUntil: "domcontentloaded" });
    // Bracket order for four: 1v4 and 2v3 feed the final.
    await recordSeries(page, card(page, s1, s4), [s1, s4]);
    await finishRecording(page);
    await recordSeries(page, card(page, s2, s3), [s2, s3]);
    await finishRecording(page);
    await recordSeries(page, card(page, s1, s2), [s1, s2]);
    await finishRecording(page);
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    const played = (await getTournament(request, tournament.id))!;
    expect(played).toMatchObject({ status: "completed", winnerId: s1.id });
    expect(played.matches.find((m) => m.id === "r1m0")!.matchRecordIds).toHaveLength(1);
    // Match ids are reused after a delete, so compare games per pair, not ids.
    const gamesBetween = async (a: ApiPlayer, b: ApiPlayer) =>
      (await storedMatches(request)).filter(
        (m) => m.playerIds.includes(a.id) && m.playerIds.includes(b.id),
      ).length;
    const finalGamesBefore = await gamesBetween(s1, s2);
    const upsetGamesBefore = await gamesBetween(s1, s4);

    // The 4 seed beat the 1 seed after all: 5-11.
    await card(page, s1, s4).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox").nth(0).fill("5");
    await dialog.getByRole("textbox").nth(1).fill("11");
    await dialog.getByRole("button", { name: "Update Result" }).click();
    await expect(dialog.getByRole("button", { name: "Done" })).toBeVisible();
    await finishRecording(page);

    await expect(page.getByText("Tournament Winner")).toHaveCount(0);
    expect(await cardScores(card(page, s1, s4))).toEqual(["5", "11"]);
    await expect(card(page, s4, s2)).toBeEnabled();
    await expect(card(page, s1, s2)).toHaveCount(0);
    const edited = (await getTournament(request, tournament.id))!;
    expect(edited.status).toBe("active");
    expect(edited.winnerId).toBeUndefined();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("Active", { exact: true })).toBeVisible();
    // The stale final game was deleted; the replaced 1v4 game was swapped for the new one.
    expect(await gamesBetween(s1, s2)).toBe(finalGamesBefore - 1);
    expect(await gamesBetween(s1, s4)).toBe(upsetGamesBefore);
    const newest = (await storedMatches(request))
      .filter((m) => m.playerIds.includes(s1.id) && m.playerIds.includes(s4.id))
      .sort((a, b) => b.id - a.id)[0];
    expect(newest).toMatchObject({ winnerId: s4.id, scores: [5, 11] });
  });

  // KNOWN BUG: #197. Passes while the header badge is stale; goes red once fixed.
  test.fail("KNOWN BUG: #197 status badge reads Completed as soon as the final is recorded", async ({
    page,
    players,
    request,
    token,
    loggedIn,
  }, testInfo) => {
    const [one, two] = players;
    const tournament = await createTournament(request, token, `E2E Badge w${testInfo.parallelIndex} ${Date.now()}`, [one, two]);
    createdIds.push(tournament.id);
    await loggedIn();
    await page.goto(`/tournament/${tournament.id}`, { waitUntil: "domcontentloaded" });
    await recordSeries(page, card(page, one, two), [one, two]);
    await finishRecording(page);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByText("Tournament Winner")).toBeVisible();
    await expect(page.getByText("Completed", { exact: true })).toBeVisible({ timeout: 3_000 });
  });

  test("signed-out visitors see the bracket but cannot record", async ({
    page,
    players,
    record,
    request,
    token,
  }, testInfo) => {
    const four = players.slice(0, 4);
    await spreadRatings(record, players);
    const [s1, , , s4] = await expectedSeeding(request, four);
    const tournament = await createTournament(request, token, `E2E Public w${testInfo.parallelIndex} ${Date.now()}`, four);
    createdIds.push(tournament.id);

    await page.goto(`/tournament/${tournament.id}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: tournament.name })).toBeVisible();
    await expect(page.getByText("Sign in to record match results.")).toBeVisible();
    await expect(card(page, s1, s4)).toBeDisabled();
    await expect(page.getByRole("button", { name: "Delete tournament" })).toHaveCount(0);
  });
});
